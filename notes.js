// 笔记：一篇一份大纲（RemNote 式），单词 / 例句 / 课文句子就是复习里的卡片，可以在页面里直接练
import * as store from "./store.js";
import * as pl from "./player.js";
import * as data from "./data.js";
import { mergeUnit, plain } from "./content.js";
import { gramPoints } from "./steps.js";
import { settle, done, dayKey } from "./srs.js";
import { richHTML, mixHTML } from "./rich.js";
import { watchCard, jaSize, cardKeys, undoButton } from "./cards.js";
import { unitTree, levelTree, allCards, countCards, practiceOrder, searchHits, jaText } from "./notes-core.js";
import { mountMindmap } from "./mindmap.js";
import { NOTE_VIEWS } from "./net-core.js";
import { moreHTML } from "./net.js";
import { $, $$, I, esc, ls, ACTS, PAGES, seg, onKey, isOn, toast } from "./ui.js";

const MASKS = [["zh", "遮中文"], ["ja", "遮日语"], ["none", "都显示"]];
const viewOf = () => (ls.get("n1jp.nview") === "map" ? "map" : "outline");
const maskOf = () => (MASKS.some(([k]) => k === ls.get("n1jp.nmask")) ? ls.get("n1jp.nmask") : "zh");
const KEYS = [
  ["大纲里", [["↑ ↓", "上一行 / 下一行"], ["→", "展开；已展开就进到第一行"], ["←", "收起；已收起就回到上一层"], ["空格", "翻开 / 盖回"], ["P", "练这一枝"], ["R", "听这一行的原声"], ["/", "搜索"], ["[ ]", "上一篇 / 下一篇"], ["Esc", "取消选中"], ["?", "打开 / 关掉这张表"]]],
  ["练卡片时", [["空格", "翻面；翻面后是认识"], ["D", "不认识"], ["R", "听原声"], ["Z", "撤销"], ["Esc", "回到笔记"]]],
];
const folds = new Map(); // 手动展开 / 收起过的：篇或级 id → { 节点 id: true / false }

let V = null, off = null;

const notesHref = (id) => `#notes/${encodeURIComponent(id)}`;
const go = (id) => { if (id) location.hash = notesHref(id); };

// 有讲义的级和篇才列出来（只有声音的没东西可记）
function books() {
  return (data.catalog?.levels || []).filter((l) => data.readyLevels.has(l.id))
    .map((level) => ({ level, units: pl.unitsOf(level.id).filter((u) => u.lessons.some((x) => x.handout)) }))
    .filter((b) => b.units.length);
}

const unitLabel = (u) => `第 ${u.no} ${u.grouped ? "篇" : "课"} ${data.titleText(u)}`;
function listHTML(all, level, on) {
  return all.map((b) => `<a class="n-ml lv" href="${notesHref(b.level.id)}" ${b.level.id === on ? 'aria-current="page"' : ""}>${esc(b.level.name)} 总览</a>
    ${b.level.id === level ? b.units.map((u) => `<a class="n-ml" href="${notesHref(u.id)}" ${u.id === on ? 'aria-current="page"' : ""}>${esc(unitLabel(u))}</a>`).join("") : ""}`).join("");
}
function selectHTML(all, on) {
  const opt = (id, name) => `<option value="${esc(id)}" ${id === on ? "selected" : ""}>${esc(name)}</option>`;
  return `<label class="pickunit"><select class="n-pick" aria-label="看哪一篇">${all.map((b) => `<optgroup label="${esc(b.level.name)}">${opt(b.level.id, `${b.level.name} 总览`)}${b.units.map((u) => opt(u.id, unitLabel(u))).join("")}</optgroup>`).join("")}</select></label>`;
}

PAGES.notes = async (r, alive, main) => {
  off?.(); off = null; V?.map?.destroy(); V = null;
  if (!alive()) return;
  const all = books();
  if (!all.length) { main.innerHTML = `<div class="empty"><p>还没有能做笔记的内容。</p><a class="btn" href="#courses">去课程</a></div>`; return; }
  const units = all.flatMap((b) => b.units);
  let book = all.find((b) => b.level.id === r.a), unit = null;
  if (!book) {
    const want = r.a ? pl.unit(r.a) || pl.info(r.a)?.unit : data.currentUnit();
    unit = units.find((u) => u === want) || (r.a ? null : units[0]);
    if (!unit) { main.innerHTML = `<div class="empty"><p>没有这一篇的笔记。</p><a class="btn" href="${notesHref(units[0].id)}">看第一篇</a></div>`; return; }
    book = all.find((b) => b.units.includes(unit));
  }
  main.innerHTML = `<div class="loading">正在读…</div>`;
  let p = null, root, failed = "";
  if (unit) {
    p = await data.loadUnit(unit);
    if (!alive()) return;
    failed = p.failed;
    root = unitTree(p, unit);
  } else {
    const items = await Promise.all(book.units.map(async (u) => {
      const parts = await Promise.all(u.lessons.map(async (lesson) => {
        let handout = null;
        try { handout = lesson.handout ? await data.readLesson(lesson) : null; } catch (e) { failed = e.message; }
        return { lesson, handout };
      }));
      return { unit: u, title: data.titles[u.id] || data.titleText(u), points: gramPoints(mergeUnit(parts).gram) };
    }));
    if (!alive()) return;
    root = levelTree(book.level, items);
  }
  const id = unit ? unit.id : book.level.id;
  ls.set("n1jp.nlast", id);
  const i = unit ? units.indexOf(unit) : -1;
  const prev = unit ? units[i - 1]?.id : "", next = unit ? units[i + 1]?.id : book.units[0].id;
  const title = unit ? data.titleHTML(unit) : `<span class="tzh only">${esc(book.level.name)} 总览</span>`;

  main.innerHTML = `<div class="notes">
    <nav class="panel n-list" aria-label="笔记目录">${listHTML(all, book.level.id, id)}</nav>
    <div class="n-side">${selectHTML(all, id)}</div>
    <section class="panel fill n-main">
      <div class="bar n-head"><h1>${title}</h1>${unit ? `<span class="muted">${esc(data.placeName(unit))}</span>` : ""}<span class="grow"></span>
        ${seg("n-view", NOTE_VIEWS, viewOf(), "看哪一种笔记")}
        ${unit ? `<a class="btn quiet n-learn" href="#unit/${encodeURIComponent(unit.id)}" title="去学这一${unit.grouped ? "篇" : "课"}">${I.play}<span>去学这一${unit.grouped ? "篇" : "课"}</span></a>` : ""}
        <button class="btn soft" data-act="n-go" data-v="${esc(prev || "")}" ${prev ? "" : "disabled"} aria-label="上一篇" title="上一篇（[）">${I.left}</button>
        <button class="btn soft" data-act="n-go" data-v="${esc(next || "")}" ${next ? "" : "disabled"} aria-label="下一篇" title="下一篇（]）">${I.right}</button></div>
      <div class="bar n-tools"><input class="n-q" type="search" placeholder="搜索日语、假名、中文" aria-label="搜索这份笔记" autocomplete="off" spellcheck="false">
        ${unit ? seg("n-mask", MASKS, maskOf(), "大纲遮住哪一面") : ""}
        <span class="n-lv"><span class="muted">展开到</span>${seg("n-level", [["1", "1"], ["2", "2"], ...(unit ? [["3", "3"]] : []), ["9", "全部"]], unit ? "2" : "1", "展开到第几层")}</span>
        <button class="btn quiet" data-act="n-help" aria-label="快捷键说明">${I.keyboard}<span class="nophone">快捷键</span><kbd>?</kbd></button></div>
      <div class="n-help" hidden>${KEYS.map(([t, ks]) => `<div><p class="eyebrow">${t}</p><ul class="keys">${ks.map(([k, d]) => `<li><span>${d}</span><kbd>${k}</kbd></li>`).join("")}</ul></div>`).join("")}</div>
      <div class="n-sum"></div>
      ${failed ? `<p class="note">有些内容现在读不出来。${esc(failed)} <button class="btn" data-act="reload">再试一次</button></p>` : ""}
      <div class="scroll n-tree"></div>
      <div class="n-map"></div>
      <div class="n-pr" hidden></div>
    </section></div>`;

  const parent = new Map(), byId = new Map(), depth = new Map();
  const walk = (n, d, up) => { byId.set(n.id, n); depth.set(n, d); if (up) parent.set(n, up); n.kids.forEach((c) => walk(c, d + 1, n)); };
  walk(root, 0, null);
  if (!folds.has(id)) folds.set(id, {});
  V = { id, p, unit, root, parent, byId, depth, fold: folds.get(id), level: unit ? 2 : 1, sel: null, q: "", hits: new Set(), rev: new Set(), mask: maskOf(), pr: null, prev, next, el: $(".notes", main) };

  const tree = $(".n-tree", V.el), input = $(".n-q", V.el);
  $(".n-pick", V.el).onchange = (e) => go(e.target.value);
  input.oninput = () => { V.q = input.value.trim(); draw(); };
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); input.value = V.q = ""; draw(); input.blur(); }
    else if (e.key === "Enter" || e.key === "ArrowDown") { e.preventDefault(); input.blur(); select(visible()[0]); }
  };
  tree.onclick = (e) => {
    if (e.target.closest("a, [data-say], [data-act]")) return;
    const row = e.target.closest(".n-r");
    if (!row) return;
    const n = V.byId.get(row.dataset.id);
    if (e.target.closest(".n-m")) reveal(n);
    select(n, false);
  };
  off = onKey(keys, 1);

  // 带着卡片编号来的：展开它的上层，选中、滚过去
  const focus = r.b ? allCards(root).find((n) => n.k === r.b) : null;
  if (focus) { for (let up = V.parent.get(focus); up; up = V.parent.get(up)) V.fold[up.id] = true; V.sel = focus; }
  setView(viewOf(), focus);
  $('.n-ml[aria-current="page"]', V.el)?.scrollIntoView({ block: "nearest" });
  // 外壳画完会把页面拉回顶上，所以等下一帧再滚
  if (focus && V.view !== "map") requestAnimationFrame(() => rowOf(focus)?.scrollIntoView({ block: "center" }));
};

// ---------- 大纲 / 导图 ----------
function setView(view, focus = null) {
  V.view = view;
  V.el.classList.toggle("as-map", view === "map");
  $$("[data-act=n-view]", V.el).forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === view)));
  V.map?.destroy(); V.map = null;
  $(".n-map", V.el).innerHTML = "";
  draw();
  if (view !== "map") return;
  const title = V.unit ? data.titleHTML(V.unit) : `${esc(V.root.label)} 总览`;
  V.map = mountMindmap($(".n-map", V.el), {
    id: V.id, root: V.root, title, focus,
    cards: () => store.S.cards,
    sayHTML: (n) => sayHTML(n, clipOf(n)),
    play: (n) => { const d = clipOf(n); if (d) data.playSide(d, "j"); else toast("这个节点没有原声"); },
    open: go,
    practice: practiceFrom,
    prev: () => go(V.prev), next: () => go(V.next),
    busy: () => !!V?.pr,
  });
}
const sayHTML = (n, d) => (d ? `<button class="say" data-say="${esc(d.id)}" data-clip="${esc(pl.clipKey(data.readFile(d), d.js, d.je))}" aria-label="听${data.voiceName(d)}" title="${data.voiceName(d)}">${I.sound}</button>` : "");

// ---------- 大纲 ----------
const isOpen = (n) => n.kids.length > 0 && (V.fold[n.id] ?? V.depth.get(n) < V.level);
const shownKids = (n) => (V.q ? n.kids.filter((c) => V.hits.has(c)) : isOpen(n) ? n.kids : []);
const rowOf = (n) => (n ? $(`.n-r[data-id="${n.id}"]`, V.el) : null);
const visible = () => $$(".n-r", V.el).map((el) => V.byId.get(el.dataset.id));
const clipOf = (n) => { const d = n.b && V.p?.find(n.b); return data.hasTimes(d, "j") ? d : null; };

function stateHTML(k) {
  const c = store.S.cards[k];
  if (!done(c)) return `<span class="n-cs new">新卡</span>`;
  if (c.due <= dayKey()) return `<span class="n-cs due">今天该复习</span>`;
  const [, m, d] = c.due.split("-").map(Number);
  return `<span class="n-cs">下次 ${m}月${d}日</span>`;
}
const jaHTML = (n) => `<span class="ja" lang="ja">${richHTML(n.ja)}</span>${n.kana ? `<span class="n-kana" lang="ja">${esc(n.kana)}</span>` : ""}`;
const countHTML = (n) => `练这 ${n.cc} 张${n.cd ? ` · <b>${n.cd}</b> 该复习` : ""}`;

function rowHTML(n) {
  const kids = shownKids(n), open = kids.length > 0, open2 = V.mask !== "none" && !!n.ja && !!n.zh && !V.rev.has(n.id);
  const hideJa = open2 && V.mask === "ja", hideZh = open2 && V.mask === "zh";
  const d = !hideJa && n.ja ? clipOf(n) : null;
  const main = n.ja ? jaHTML(n) : n.text ? mixHTML(n.text) : esc(n.label);
  const body = `${n.lb ? `<span class="n-lb">${esc(n.lb)}</span>` : ""}<span class="n-h ${hideJa ? "n-m" : ""}">${n.link ? `<a href="${notesHref(n.link)}">${main}</a>` : main}</span>`;
  return `<div class="n-n ${n.sec ? "sec" : ""}"><div class="n-r ${n === V.sel ? "sel" : ""} ${n.k ? "card" : ""} ${n.point || n.sub ? "point" : ""}" data-id="${n.id}">
    ${n.kids.length ? `<button class="n-tg ${open ? "open" : ""}" data-act="n-tg" data-v="${n.id}" tabindex="-1" aria-label="${open ? "收起" : "展开"}" aria-expanded="${open}">${I.right}</button>` : `<span class="n-tg leaf" aria-hidden="true"><i></i></span>`}
    <div class="n-c">${body}${n.zh ? `<span class="n-arrow" aria-hidden="true">→</span><span class="n-back ${hideZh ? "n-m" : ""}">${mixHTML(n.zh)}</span>` : ""}${n.check ? `<span class="tag">待核对</span>` : ""}
      ${sayHTML(n, d)}
      ${n.k ? stateHTML(n.k) : ""}${n.b?.t === "word" && V.p ? moreHTML(V.unit.id, V.p.idOf(n.b), plain(n.b.rich)) : ""}${n.kids.length && n.cc > (n.k ? 1 : 0) ? `<button class="form n-go" data-act="n-practice" data-v="${n.id}">${countHTML(n)}</button>` : ""}</div></div>
    ${open ? `<div class="n-k">${kids.map(rowHTML).join("")}</div>` : ""}</div>`;
}
function draw() {
  if (!V?.el.isConnected) return;
  countCards(V.root, store.S.cards, dayKey());
  if (V.view === "map") return V.map?.refresh(); // 导图时大纲藏着，不用画
  V.hits = searchHits(V.root, V.q);
  const top = V.q ? V.root.kids.filter((c) => V.hits.has(c)) : V.root.kids;
  $(".n-tree", V.el).innerHTML = top.map(rowHTML).join("") || `<div class="empty"><p>${V.q ? `没有找到「${esc(V.q)}」` : "这一篇的文字内容还没做好。"}</p></div>`;
  $(".n-sum", V.el).innerHTML = V.root.cc ? `<button class="btn primary" data-act="n-practice" data-v="${V.root.id}">${I.layers}练这一${V.unit.grouped ? "篇" : "课"}的 ${V.root.cc} 张</button>${V.root.cd ? `<span class="muted">今天该复习 ${V.root.cd} 张</span>` : ""}<span class="muted">灰条是遮住的，点一下翻开</span>` : "";
}
function select(n, scroll = true) {
  V.sel = n || null;
  $$(".n-r.sel", V.el).forEach((el) => el.classList.remove("sel"));
  const row = rowOf(V.sel);
  row?.classList.add("sel");
  if (scroll) row?.scrollIntoView({ block: "nearest" });
}
function toggle(n, open) {
  if (!n?.kids.length || V.q) return; // 搜索时显示哪些行由搜索决定
  V.fold[n.id] = open ?? !isOpen(n);
  draw();
  select(n);
}
// 翻开日语那面时顺便放原声
function reveal(n) {
  if (!n?.ja || !n.zh || V.mask === "none") return;
  if (V.rev.has(n.id)) V.rev.delete(n.id);
  else { V.rev.add(n.id); const d = V.mask === "ja" && clipOf(n); if (d) data.playSide(d, "j"); }
  draw();
}

// ---------- 练这一枝 ----------
// 选中的下面没有别的卡，就练它所在的那一组
function practiceFrom(n) {
  if (V.unit) practice(!n ? V.root : n.cc < (n.k ? 2 : 1) ? V.parent.get(n) : n);
}
function practice(n) {
  if (!n) return;
  const list = practiceOrder(allCards(n), store.S.cards, dayKey());
  if (!list.length) return toast("这一枝下面没有卡片");
  const name = n === V.root ? data.titleText(V.unit) : n.ja || n.text ? jaText(n.ja || n.text) : n.label;
  start(list, name);
}
function start(list, name) {
  V.pr = { list, name, i: 0, shown: false, right: 0, wrong: [], hist: [], t0: Date.now() };
  drawCard();
}
function closeCards() {
  V.pr = null;
  const box = $(".n-pr", V.el);
  box.hidden = true; box.innerHTML = "";
  draw();
}
const pathOf = (n) => { const out = []; for (let up = V.parent.get(n); up && up !== V.root; up = V.parent.get(up)) out.unshift(up.ja || up.text ? jaText(up.ja || up.text) : up.label); return out; };
function drawCard() {
  const s = V?.pr, box = V && $(".n-pr", V.el);
  if (!s || !box) return;
  box.hidden = false;
  const N = s.list.length, head = `<div class="n-prh"><h2>练：${esc(s.name)}</h2><button class="btn quiet" data-act="n-close">${I.x}回到笔记<kbd>Esc</kbd></button></div>`;
  if (s.i >= N) {
    box.innerHTML = `${head}<div class="endcard"><p class="eyebrow">练完了</p><p class="bignum"><b>${s.right}</b><span>/ ${N} 张认识</span></p>
      <div class="row">${s.wrong.length ? `<button class="btn primary" data-act="n-again">再练不认识的 ${s.wrong.length} 张</button>` : ""}<button class="btn soft" data-act="n-close">回到笔记</button>${undoButton("n-undo", s.hist.length)}</div></div>`;
    return;
  }
  const n = s.list[s.i], d = clipOf(n), zhFirst = V.mask === "ja" && !!n.zh, path = pathOf(n);
  const ja = `<p class="fja ja ${jaSize(jaText(n.ja))}" lang="ja">${richHTML(n.ja)}</p>`;
  const kana = n.kana ? `<p class="fpitch" lang="ja">${esc(n.kana)}</p>` : "";
  const zh = `<p class="fzh ${jaText(n.zh).length > 30 ? "long" : ""}">${n.zh ? mixHTML(n.zh) : "（没有中文）"}</p>`;
  const canSay = d && (s.shown || !zhFirst);
  box.innerHTML = `${head}<div class="quiz">
    <div class="flip ${s.shown ? "back" : ""}" ${s.shown ? "" : 'data-act="n-flip"'}><div class="ftop"><progress max="${N}" value="${s.i + 1}" aria-label="进度"></progress><span class="side">${s.i + 1} / ${N}</span>${stateHTML(n.k)}
      <span class="fsay">${undoButton("n-undo", s.hist.length)}${canSay ? `<button class="form" data-say="${esc(d.id)}" aria-label="听${data.voiceName(d)}">${I.sound}${data.voiceName(d)}<kbd>R</kbd></button>` : ""}</span></div>
      <div class="face"><p class="fhint">${path.map(esc).join(" · ")}</p>${zhFirst ? zh : ja}
        ${s.shown ? `<div class="ans">${zhFirst ? ja + kana : kana + zh}</div>` : `<p class="fhint">${zhFirst ? "先想日语怎么说" : "先想是什么意思"}，再翻面</p>`}</div></div>
    <div class="fcbtns">${s.shown ? `<button class="btn soft xl" data-act="n-rate" data-v="0">不认识<kbd>D</kbd></button><button class="btn primary xl" data-act="n-rate" data-v="1">认识<kbd>空格</kbd></button>` : `<button class="btn primary xl two" data-act="n-flip">${I.eye}翻过来<kbd>空格</kbd></button>`}</div></div>`;
  watchCard($(".flip", box));
}
function flip() {
  const s = V?.pr;
  if (!s || s.shown || s.i >= s.list.length) return;
  s.shown = true; drawCard();
  $(".n-pr .flip", V.el)?.classList.add("turn");
  const d = clipOf(s.list[s.i]);
  if (d && isOn("flipsay") && !(pl.P.mode !== "clip" && pl.playing())) data.playSide(d, "j");
}
// 记录的写法和 cards.js 的 rate / undoCard 一样
function rate(right) {
  const s = V?.pr, n = s?.list[s.i];
  if (!n) return;
  const before = store.S.cards[n.k], next = settle(before, right);
  s.hist.push({ id: n.k, before, changed: !!next, right });
  if (next) store.update((S) => { S.cards[n.k] = next; });
  pl.addStudy(Math.min(60, (Date.now() - s.t0) / 1000), 1);
  if (right) s.right++; else s.wrong.push(n);
  s.i++; s.shown = false; s.t0 = Date.now();
  drawCard();
  if (s.i >= s.list.length) store.syncNow();
}
function undo() {
  const s = V?.pr, h = s?.hist.pop();
  if (!h) return;
  if (h.changed) data.unmark(h.id, h.before);
  if (h.right) s.right--; else s.wrong.pop();
  s.i--; s.shown = false; s.t0 = Date.now();
  drawCard();
}
function say() {
  const s = V.pr, n = s.list[s.i], d = clipOf(n);
  if (!d) return toast("这一条没有原声");
  if (s.shown || V.mask !== "ja" || !n.zh) data.playSide(d, "j"); // 正面是中文时，读出来就是答案
}

// ---------- 按键 ----------
function keys(e) {
  if (!V?.el.isConnected) return false;
  const k = e.key, take = () => { e.preventDefault(); return true; };
  if (V.pr) {
    const s = V.pr;
    if (k === "Escape") { closeCards(); return take(); }
    if (k.startsWith("Arrow")) return take();
    return cardKeys(e, { shown: s.shown, end: s.i >= s.list.length, flip, rate, undo, say });
  }
  if (V.view === "map") return V.map?.key(e) === true;
  const help = $(".n-help", V.el);
  if (k === "?" || k === "？" || (e.shiftKey && e.code === "Slash")) { help.hidden = !help.hidden; return take(); }
  if (k === "Escape") {
    if (!help.hidden) { help.hidden = true; return take(); }
    if (V.sel) { select(null); return take(); }
    return false;
  }
  if (k === "/") { $(".n-q", V.el).focus(); return take(); }
  if (k === "[" || k === "【") { go(V.prev); return take(); }
  if (k === "]" || k === "】") { go(V.next); return take(); }
  if (k === "p" || k === "P") { practiceFrom(V.sel); return take(); }
  if (k === "ArrowDown" || k === "ArrowUp") {
    const list = visible(), i = list.indexOf(V.sel);
    select(list[k === "ArrowDown" ? Math.min(list.length - 1, i + 1) : Math.max(0, i - 1)]);
    return take();
  }
  const n = V.sel;
  if (!n) return false; // 没选中行时，空格和左右键还归播放器
  if (k === "ArrowRight") { if (n.kids.length && !V.q && !isOpen(n)) toggle(n, true); else if (shownKids(n)[0]) select(shownKids(n)[0]); return take(); }
  if (k === "ArrowLeft") { const up = V.parent.get(n); if (!V.q && isOpen(n)) toggle(n, false); else if (up && up !== V.root) select(up); return take(); }
  if (e.code === "Space") {
    if (!e.repeat) { if (n.ja && n.zh && V.mask !== "none") reveal(n); else toggle(n); }
    return take();
  }
  if (k === "Enter" && n.link) { go(n.link); return take(); }
  if (k === "r" || k === "R") { const d = clipOf(n); if (d) data.playSide(d, "j"); else toast("这一行没有原声"); return take(); }
  return false;
}

Object.assign(ACTS, {
  "n-go": (b) => go(b.dataset.v),
  "n-view": (b) => {
    const v = b.dataset.v, here = location.hash.split("/")[0] === "#notes";
    if (v === "gram" || v === "word") { location.hash = `#net/${v}`; return; }
    ls.set("n1jp.nview", v);
    if (here) setView(v); else location.hash = notesHref(ls.get("n1jp.nlast") || "").replace(/\/$/, "");
  },
  "n-tg": (b) => toggle(V?.byId.get(b.dataset.v)),
  "n-mask": (b) => {
    ls.set("n1jp.nmask", b.dataset.v);
    V.mask = b.dataset.v; V.rev.clear();
    $$("[data-act=n-mask]", V.el).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    draw();
  },
  "n-level": (b) => {
    V.level = Number(b.dataset.v);
    for (const k in V.fold) delete V.fold[k];
    $$("[data-act=n-level]", V.el).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    draw();
  },
  "n-help": () => { const h = $(".n-help", V.el); h.hidden = !h.hidden; },
  "n-practice": (b) => practice(V?.byId.get(b.dataset.v)),
  "n-flip": () => flip(),
  "n-rate": (b) => rate(b.dataset.v === "1"),
  "n-undo": () => undo(),
  "n-close": () => closeCards(),
  "n-again": () => start(V.pr.wrong, V.pr.name),
});
