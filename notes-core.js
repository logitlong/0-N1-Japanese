// 课程笔记的大纲树（纯函数）：建树、数卡片、搜索命中、摘日语文字
import { plain } from "./content.js";
import { done } from "./srs.js";

export const jaText = (rich) => plain(rich);
// 按注音读出来的样子，搜假名用
export const kanaText = (rich) => (typeof rich === "string" ? rich : Array.isArray(rich) ? rich.map((x) => (typeof x === "string" ? x : Array.isArray(x) ? x[1] || x[0] || "" : kanaText(x?.r))).join("") : "");
export const hasRuby = (rich) => Array.isArray(rich) && rich.some((x) => Array.isArray(x) || hasRuby(x?.r));
// 片假名和平假名算一样
export const fold = (s) => String(s ?? "").toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

const filled = (rich) => plain(rich).trim() !== "";
const noBullet = (rich) => (Array.isArray(rich) && typeof rich[0] === "string" ? [rich[0].replace(/^\s*[*•]\s*/, ""), ...rich.slice(1)] : rich);
// “意思：……” → ["意思", "……"]
export function splitLabel(rich) {
  const r = noBullet(rich), first = typeof r === "string" ? r : Array.isArray(r) && typeof r[0] === "string" ? r[0] : "";
  const m = first.match(/^\s*([^:：\s]{2,5})[:：]\s*/);
  if (!m) return ["", r];
  const rest = first.slice(m[0].length);
  return [m[1], typeof r === "string" ? rest : [rest, ...r.slice(1)]];
}

// 节点：{ id, ja?, zh?, text?, lb?, label?, kana?, k?（学习记录的编号）, b?（原来的块）, sec?, kids }
function builder(idOf) {
  let n = 0;
  const seen = new Set(), words = new Map();
  const node = (o) => ({ id: `n${n++}`, kids: [], ...o });
  const card = (b) => { const k = idOf(b); if (!k || seen.has(k)) return ""; seen.add(k); return k; };
  const many = (list) => (list || []).flatMap(block);
  const note = (rich, o = {}) => { const [lb, text] = splitLabel(rich); return filled(text) ? node({ lb, text, ...o }) : lb ? node({ text: lb }) : null; };
  const under = (b) => [
    ...(filled(b.mem) ? [node({ lb: "记法", text: b.mem })] : []),
    ...many(b.notes), ...many(b.words), ...many(b.examples),
  ];
  function sentence(b) {
    const kids = under(b);
    if (!filled(b.rich)) return kids;
    return [node({ ja: b.rich, zh: filled(b.zh) ? b.zh : null, b, k: card(b), check: !!b.review, kids })];
  }
  // isCard：单词表里的词才是卡片，例句下面收的词只是列出来
  function word(b, isCard) {
    const id = isCard ? idOf(b) : "", old = id && words.get(id);
    if (old) { old.kids.push(...under(b)); return []; } // 同一个词出现两次的只留一行
    if (!filled(b.rich)) return under(b);
    const kana = b.kana && !hasRuby(b.rich) && b.kana !== plain(b.rich) ? b.kana : "";
    const x = node({ ja: b.rich, zh: filled(b.zh) ? b.zh : null, kana, reading: b.kana || "", b, k: isCard ? card(b) : "", check: !!b.review });
    if (id) words.set(id, x);
    x.kids = under(b);
    return [x];
  }
  function block(b) {
    if (!b || b.t === "img") return [];
    if (b.t === "ex") return sentence(b);
    if (b.t === "text") return b.sents?.length ? [...b.sents.flatMap((s) => sentence({ ...s, t: "ex", lesson: b.lesson })), ...many(b.notes)] : sentence(b);
    if (b.t === "word") return word(b, false);
    const x = note(b.rich, { check: !!b.review }), kids = [...many(b.words), ...many(b.examples)];
    if (!x) return kids;
    x.kids = kids;
    return [x];
  }
  return { node, block, word };
}

// p：data.loadUnit 的结果（用到 content、points、idOf）
export function unitTree(p, unit) {
  const { node, block, word } = builder(p.idOf);
  const root = node({ label: unit.id });
  const section = (label, kids) => { if (kids.length) root.kids.push(node({ label, sec: true, kids })); };
  section("假名", (p.content.lead || []).flatMap((b) => (b.t === "kana" ? [node({ text: [`${b.name}：${b.cells.filter(Boolean).map((c) => `${c.h} ${c.k} ${c.r}`).join("、")}`] })]
    : b.t === "alike" ? [node({ lb: "容易混淆", text: [b.items.map((x) => `${x.h || x.k} ${x.r}`).join("、")] })] : b.t === "table2" ? b.rows.map((r) => node({ text: [r.join("：")] })) : block(b))));
  section(unit.grouped ? "课文" : "句子", p.content.text.filter((b) => b.t !== "h").flatMap(block));
  section("语法", p.points.flatMap((g) => {
    const part = (c) => (c.items || []).flatMap(block);
    const kids = part(g);
    for (const c of g.more || []) {
      if (c.name && filled(c.name)) kids.push(node({ text: c.name, sub: true, kids: part(c) }));
      else kids.push(...part(c));
    }
    const named = g.name && filled(g.name);
    return named || kids.length ? [node({ ...(named ? { text: g.name } : { label: "说明" }), point: true, check: !!g.review, kids })] : [];
  }));
  section("单词", p.content.words.filter((b) => b.t !== "h").flatMap((b) => (b.t === "word" ? word(b, true) : b.t === "nums" ? [node({ text: [b.items.map((x) => `${plain(x.rich)}（${x.kana}）`).join("、")] })] : block(b))));
  return root;
}

// items：[{ unit, title, points }]
export function levelTree(level, items) {
  let n = 0;
  const node = (o) => ({ id: `n${n++}`, kids: [], ...o });
  return node({ label: level.name, kids: items.map(({ unit, title, points }) => node({
    link: unit.id, lb: `第 ${unit.no} ${unit.grouped ? "篇" : "课"}`, ja: title, sec: true,
    kids: points.flatMap((g) => [g, ...(g.more || [])]).filter((g) => g.name && filled(g.name)).map((g) => node({ text: g.name })),
  })) });
}

export const allCards = (n, out = []) => { if (n.k) out.push(n); n.kids.forEach((c) => allCards(c, out)); return out; };
const isDue = (card, today) => done(card) && card.due <= today;
// 每个节点下面有几张卡（cc）、几张今天该复习（cd）
export function countCards(n, cards, today) {
  let c = n.k ? 1 : 0, d = n.k && isDue(cards[n.k], today) ? 1 : 0;
  for (const x of n.kids) { countCards(x, cards, today); c += x.cc; d += x.cd; }
  n.cc = c; n.cd = d;
  return n;
}
// 该复习的先来，新卡其次，没到期的最后
export function practiceOrder(list, cards, today) {
  const rank = (n) => (!done(cards[n.k]) ? 1 : isDue(cards[n.k], today) ? 0 : 2);
  return [...list].sort((a, b) => rank(a) - rank(b));
}

const haystack = (n) => fold([n.label, n.lb, n.kana, n.reading, ...[n.ja, n.zh, n.text].flatMap((r) => (r ? [plain(r), kanaText(r)] : []))].filter(Boolean).join("\n"));
// 含这个词的行，连同它的上层
export function searchHits(root, query) {
  const q = fold(query).trim(), hit = new Set();
  if (!q) return hit;
  const walk = (n) => {
    let m = n !== root && haystack(n).includes(q);
    for (const c of n.kids) if (walk(c)) m = true;
    if (m) hit.add(n);
    return m;
  };
  walk(root);
  return hit;
}
