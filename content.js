// 把一篇里几课的原始内容拆开、合并成 课文 / 单词 / 语法 三份（纯函数）
export const plain = (rich) => (typeof rich === "string" ? rich : Array.isArray(rich) ? rich.map((x) => (typeof x === "string" ? x : Array.isArray(x) ? x[0] ?? "" : plain(x?.r))).join("") : "");

const sectionOf = (name) => (/单词|生词|词汇/.test(name) ? "words" : /语法|句型|文法/.test(name) ? "gram" : /课文|会话|本文|短文/.test(name) ? "text" : "");

// 「1時、2時、3時…」这类读法表（num）：连着的收成一块，按数字从小到大排，网页排成格子，不进单词卡
const DIGIT = { 〇: 0, 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }, UNIT = { 十: 10, 百: 100, 千: 1000 };
export function numValue(text) {
  const a = String(text).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)), m = a.match(/^\d+/);
  if (m) return Number(m[0]);
  const k = a.match(/^[〇零一二三四五六七八九十百千万億]+/)?.[0];
  if (!k) return null;
  let all = 0, part = 0, d = 0;
  for (const c of k) {
    if (c in DIGIT) d = DIGIT[c];
    else if (c in UNIT) { part += (d || 1) * UNIT[c]; d = 0; }
    else { all += (part + d || 1) * (c === "万" ? 1e4 : 1e8); part = d = 0; }
  }
  return all + part + d;
}
export function groupNums(words) {
  const out = [];
  for (const b of words) {
    if (!(b.t === "word" && b.num)) { out.push(b); continue; }
    if (out.at(-1)?.t !== "nums") out.push({ t: "nums", items: [], lesson: b.lesson });
    out.at(-1).items.push(b);
  }
  for (const g of out) if (g.t === "nums") {
    let last = 0; // 没有数字的（睦月）跟着它前面那个；「何時」放最后
    g.items = g.items.map((b, i) => { const t = plain(b.rich), v = /^(何|幾|いく)/.test(t) ? Infinity : numValue(t) ?? last; last = v === Infinity ? last : v; return { b, v, i }; })
      .sort((a, b) => (a.v === b.v ? a.i - b.i : a.v < b.v ? -1 : 1)).map((x) => x.b);
  }
  return out;
}

// 和讲义脚本一样的算法：日语纯文字去掉空白后 sha1 的前 8 位（课文分句没有现成的 key 时用）
export function sha1(text) {
  const b = new TextEncoder().encode(text), n = (((b.length + 8) >> 6) + 1) * 16, w = new Int32Array(n);
  b.forEach((x, i) => { w[i >> 2] |= x << (24 - (i % 4) * 8); });
  w[b.length >> 2] |= 0x80 << (24 - (b.length % 4) * 8);
  w[n - 1] = b.length * 8;
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0], rol = (x, k) => (x << k) | (x >>> (32 - k)), m = new Int32Array(80);
  for (let o = 0; o < n; o += 16) {
    let [a, c, d, e, f] = h;
    for (let i = 0; i < 80; i++) {
      m[i] = i < 16 ? w[o + i] : rol(m[i - 3] ^ m[i - 8] ^ m[i - 14] ^ m[i - 16], 1);
      const [g, k] = i < 20 ? [(c & d) | (~c & e), 0x5a827999] : i < 40 ? [c ^ d ^ e, 0x6ed9eba1] : i < 60 ? [(c & d) | (c & e) | (d & e), 0x8f1bbcdc] : [c ^ d ^ e, 0xca62c1d6];
      const t = (rol(a, 5) + g + f + k + m[i]) | 0;
      f = e; e = d; d = rol(c, 30); c = a; a = t;
    }
    [a, c, d, e, f].forEach((x, i) => { h[i] = (h[i] + x) | 0; });
  }
  return h.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
export const keyOf = (rich) => sha1(plain(rich).replace(/\s/g, "")).slice(0, 8);

// 例句后面缩进列出的词跟着例句走；写明属于上一句的说明（of）也挂到那句下面
function groupItems(blocks) {
  const out = [];
  let ex = null; // 上一句例句
  for (const b of blocks || []) {
    const last = out.at(-1);
    if (b?.t === "word" && last?.t === "ex") (last.words ||= []).push(b);
    else if (b?.t === "note" && b.of && b.of === ex?.key) (ex.notes ||= []).push(b);
    else if (b?.t) {
      const c = { ...b };
      out.push(c);
      if (c.t === "ex") ex = c;
    }
  }
  return out;
}

// 这个标题后面（中间只隔着别的小标题）就是课文
function beforeText(blocks, i) {
  let j = i + 1;
  while (blocks[j]?.t === "h" && !sectionOf(plain(blocks[j].rich))) j++;
  return blocks[j]?.t === "text";
}

// 发音篇：「单词」这个标题前面的（假名表、写法、说明）照讲义的顺序整块放在 lead，后面的是单词
export function splitLesson(lesson, handout) {
  const blocks = handout?.blocks || [], at = String(lesson.id).startsWith("fy-") ? blocks.findIndex((b) => b.t === "h" && plain(b.rich).trim() === "单词") : -1;
  if (at < 0) return splitBlocks(lesson, blocks);
  return { ...splitBlocks({ ...lesson, kind: "单词" }, blocks.slice(at + 1)), lead: blocks.slice(0, at).filter((b) => !(b.t === "h" && b.level === 1)).map((b) => ({ ...b, lesson: lesson.id })) };
}
// 一课 → { text, words, gram }；每个块记下它来自哪一课（lesson）
function splitBlocks(lesson, blocks) {
  const out = { text: [], words: [], gram: [] };
  let section = lesson.kind === "单词" ? "words" : lesson.kind === "语法" ? "gram" : "text";
  let card = null, host = null; // host：可以挂说明和例句的上一个词或例句
  const tag = (b) => ({ ...b, lesson: lesson.id });
  const looseCard = (name) => { card = { name, items: [], lesson: lesson.id }; out.gram.push(card); return card; };
  for (let i = 0; i < blocks.length; i++) {
    const raw = blocks[i];
    if (!raw?.t) continue;
    const b = tag(raw);
    if (b.t === "h" && b.level === 1) continue; // 每课开头重复的大标题
    // 课文的题目和副题
    if (b.t === "h" && !sectionOf(plain(b.rich)) && beforeText(blocks, i)) { section = "text"; out.text.push(b); card = host = null; continue; }
    if (b.t === "h") {
      const s = sectionOf(plain(b.rich));
      if (s) { section = s; card = host = null; continue; }
      host = null;
      if (section === "gram") looseCard(b.rich); else out[section].push(b);
    } else if (b.t === "gram") {
      section = "gram"; card = host = null;
      out.gram.push({ n: b.n, name: b.name, review: b.review, lesson: lesson.id, items: groupItems(b.items).map(tag) });
    } else if (b.t === "text") {
      section = "text"; out.text.push(b); card = host = null;
    } else if (section === "gram") {
      const c = card || looseCard(null);
      const last = c.items.at(-1);
      if (b.t === "word" && last?.t === "ex") (last.words ||= []).push(b); else c.items.push(b);
    } else if (b.t === "word") {
      if (host?.t === "ex" && ((b.depth || 0) > 0 || (b.of && b.of === host.key))) (host.words ||= []).push(b);
      else { out.words.push(b); host = b; section = "words"; }
    } else if (b.t === "ex") {
      if (host?.t === "word" || host?.under) (host.under ? host.under : host).examples = [...((host.under || host).examples || []), b];
      else { out[section].push(b); host = b; }
      if (host?.t === "word") host = { t: "ex", under: host, words: null };
    } else if (b.t === "img") {
      out[section].push(b);
    } else { // note、p 和认不出的：挂在前一个词或例句下面
      const target = host?.under || host;
      if (target) (target.notes ||= []).push(b); else out[section].push(b);
    }
  }
  return out;
}

// units: [{ lesson, handout }]，按目录顺序
export function mergeUnit(units) {
  const parts = units.map(({ lesson, handout }) => ({ lesson, handout, ...splitLesson(lesson, handout) }));
  const prefer = (kind) => [...parts].sort((a, b) => (b.lesson.kind === kind) - (a.lesson.kind === kind));
  const text = prefer("课文").find((p) => p.text.some((b) => b.t === "text" || b.t === "ex"))?.text || prefer("课文").find((p) => p.text.length)?.text || [];
  const unique = (kind, field, idOf) => {
    const seen = new Set(), out = [];
    for (const p of prefer(kind)) {
      const mine = [];
      for (const x of p[field]) {
        const id = idOf(x);
        if (id && seen.has(id)) continue; // 只去掉别的课里已经有的；同一课里的全部保留
        if (id) mine.push(id);
        out.push(x);
      }
      mine.forEach((id) => seen.add(id));
    }
    return out;
  };
  // 别的课里的小标题不重复带过来
  // 别的课里课文旁边的插图也带上
  const have = new Set(text.filter((b) => b.t === "img").map((b) => b.f));
  const images = parts.flatMap((p) => p.text).filter((b) => b.t === "img" && !have.has(b.f) && have.add(b.f));
  const words = unique("单词", "words", (b) => (b.t === "word" ? `w:${plain(b.rich)}|${plain(b.zh)}|${plain(b.mem)}` : b.t === "h" ? `h:${plain(b.rich)}` : ""));
  const gram = unique("语法", "gram", (g) => (g.name ? `${plain(g.name)}|${g.items.map((x) => plain(x.rich)).join("")}` : "")).filter((g) => g.name || g.items.length);
  return { text: [...text, ...images], words: groupNums(words), gram, lead: parts.flatMap((p) => p.lead || []), fromAudio: units.some((u) => u.handout?.from === "audio") };
}

// 文字 → 原声：先找同一课的练习，再找同一篇别的课
export function clipFinder(drillsByLesson, ids) {
  const all = new Map();
  for (const id of ids) for (const d of drillsByLesson.get(id) || []) all.set(d.id, d);
  return (block) => {
    if (!block?.key) return null;
    for (const id of [block.lesson, ...ids]) { const d = all.get(`${id}-${block.key}`); if (d) return d; }
    return null;
  };
}
