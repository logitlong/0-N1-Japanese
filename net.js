// 语法归类、易混词：把意思相近、容易弄混的放在一起；点开一个单词，看它和谁容易混、还在哪里出现过
import * as store from "./store.js";
import * as pl from "./player.js";
import * as data from "./data.js";
import { net, loadNet, loadSeen, seenOf, wordGroups, gramGroups } from "./net-data.js";
import { NOTE_VIEWS, KINDS, bare, filterGroups, levelsIn, levelOfGroup, sections, runOf, doneOf, mixRun, learnedOf, moreText } from "./net-core.js";
import { richHTML, mixHTML, pitchOf } from "./rich.js";
import { plain } from "./content.js";
import { lessonOfCard } from "./srs.js";
import { formsHTML, marks, syncMarks } from "./render.js";
import { sayBtn } from "./use.js";
import { startRun } from "./quiz.js";
import { $, $$, I, esc, ls, ACTS, PAGES, seg, onKey, toast } from "./ui.js";

const href = (id) => `#net/${encodeURIComponent(id)}`;
const scope = () => (ls.get("n1jp.nscope") === "mine" ? "mine" : "all");
const learned = () => new Set(data.startedLessons().map((l) => pl.info(l.id)?.unit.id));
// 别的级的词，写明是哪一级
const unitName = (id, own) => { const u = pl.unit(id); return u ? `${own && u.level.id !== own ? `${u.level.id.toUpperCase()} ` : ""}第 ${u.no} ${u.grouped ? "篇" : "课"}` : ""; };
const NAME = { gram: "语法归类", word: "易混词" };
const views = (on) => seg("n-view", NOTE_VIEWS, on, "看哪一种笔记");
// 看哪一级：选过就记住，没选过就是正在学的那一级
const levelNow = () => {
  const all = levelsIn(N.shown || [], N.t), v = ls.get("n1jp.nlevel"), cur = data.currentUnit()?.level.id;
  return all.length < 2 || v === "all" ? "" : all.includes(v) ? v : all.includes(cur) ? cur : "";
};
let N = { t: "gram", q: "", list: [], off: null };

const doneHTML = (g) => {
  const d = doneOf(g, store.S.quiz[`net/${g.id}`]);
  return d.done ? `<span class="net-done ${d.right === d.n ? "ok" : ""}">${d.right === d.n ? I.check : ""}${d.right} / ${d.n}</span>` : "";
};
const cardHTML = (g, mine) => `<a class="panel net-card ${mine && !learnedOf(g, mine) ? "later" : ""}" href="${href(g.id)}"><b>${esc(g.name)}${doneHTML(g)}</b><span class="net-ms" lang="ja">${g.members.map((m) => `<span>${esc(m.ja)}</span>`).join("")}</span></a>`;
function listHTML() {
  const mine = learned(), list = filterGroups(N.shown, { t: N.t, q: N.q, level: levelNow(), learned: scope() === "mine" ? mine : null });
  N.list = list;
  if (!list.length) return `<div class="empty"><p>${N.q ? `没有找到「${esc(N.q)}」${levelNow() ? "，可以选「全部」级别再找" : ""}` : "学过的篇里还没有。学到的会自动出现在这里。"}</p></div>`;
  return sections(list).map((s) => `${s.name ? `<h2 class="net-sec">${s.name}<small>${s.groups.length} 组</small></h2>` : ""}<div class="net-grid">${s.groups.map((g) => cardHTML(g, mine)).join("")}</div>`).join("");
}

PAGES.net = async (r, alive, main) => {
  N.off?.(); N.off = null;
  if (!main.querySelector(".net")) main.innerHTML = `<div class="loading">正在读…</div>`;
  const ix = await loadNet();
  if (!alive()) return;
  N.shown = ix.list;
  if (!ix.list.length) { main.innerHTML = `<div class="notes net"><section class="panel fill n-main"><div class="bar n-head"><h1>${NAME[r.a] || NAME.gram}</h1><span class="grow"></span>${views(r.a || "gram")}</div><div class="empty"><p>内容还没做好，或者现在读不到。</p><button class="btn" data-act="reload">再试一次</button></div></section></div>`; return; }
  const g = ix.byId.get(r.a);
  N.t = g ? g.t : r.a === "word" ? "word" : "gram";
  if (g) return drawGroup(g, main);
  const lvs = levelsIn(ix.list, N.t);
  N.count = () => `${(levelNow() || (lvs.length > 1 ? "全部" : lvs[0] || "")).toUpperCase()} · ${filterGroups(ix.list, { t: N.t, level: levelNow() }).length} 组`;
  main.innerHTML = `<div class="notes net"><section class="panel fill n-main">
    <div class="bar n-head"><h1>${NAME[N.t]}</h1><span class="muted net-count">${N.count()}</span><span class="grow"></span>${views(N.t)}</div>
    <div class="bar n-tools"><input class="n-q" type="search" placeholder="搜索日语、假名、中文" aria-label="搜索这些组" autocomplete="off" spellcheck="false" value="${esc(N.q)}">
      ${lvs.length > 1 ? seg("net-level", [["all", "全部"], ...lvs.map((x) => [x, x.toUpperCase()])], levelNow() || "all", "看哪一级") : ""}
      ${seg("net-scope", [["all", "全部"], ["mine", "学过的"]], scope(), "看哪些组")}
      <button class="btn primary" data-act="net-mix">${I.target}随机考 10 题</button></div>
    <div class="scroll net-list">${listHTML()}</div></section></div>`;
  const q = $(".n-q", main), draw = () => { N.q = q.value; $(".net-list", main).innerHTML = listHTML(); };
  q.oninput = draw;
  q.onkeydown = (e) => { if (e.key === "Escape") { q.value = ""; draw(); q.blur(); } };
  N.off = onKey((e) => { if (e.key !== "/" || !q.isConnected) return false; e.preventDefault(); q.focus(); return true; }, 1);
};

function memberHTML(g, m) {
  const word = g.t === "word" && !m.out, r = word ? store.S.cards[m.id]?.r : undefined;
  const from = m.out ? `<span class="muted">教材里没有，拿来比较</span>`
    : word ? `<button class="btn quiet" data-act="word-open" data-id="${esc(m.id)}">${I.link}${unitName(m.unit, levelOfGroup(g))}，看更多</button>`
    : `<button class="btn quiet" data-act="net-gram" data-id="${esc(m.id)}" data-unit="${esc(m.unit)}">${unitName(m.unit, levelOfGroup(g))}的讲解${I.right}</button>`;
  return `<article class="net-m"><header><h2 class="ja" lang="ja">${esc(m.ja)}</h2>${m.kana ? `<span class="n-kana" lang="ja">${esc(m.kana)}</span>` : ""}${r === 1 ? `<span class="tag">认识</span>` : r === 0 ? `<span class="tag bad">不认识</span>` : ""}</header>
    ${g.t === "word" && m.zh ? `<p class="net-zh">${esc(m.zh)}</p>` : ""}<p class="net-diff">${mixHTML(m.diff)}</p>
    <div class="net-ex"><p class="ja" lang="ja">${richHTML(m.ex)}${m.at ? sayBtn(g.audio, m.at, "例句") : ""}</p><p class="muted">${esc(m.exZh)}</p></div><footer>${from}</footer></article>`;
}
function drawGroup(g, main) {
  const all = N.list.includes(g) ? N.list : filterGroups(N.shown, { t: g.t, level: levelOfGroup(g) }), i = all.indexOf(g), prev = all[i - 1], next = all[i + 1];
  main.innerHTML = `<div class="notes net"><section class="panel fill n-main">
    <div class="bar n-head"><a class="goback" href="#net/${g.t}" aria-label="回${NAME[g.t]}">${I.left}</a><h1>${esc(g.name)}</h1><span class="muted">${KINDS[g.kind] || NAME[g.t]}</span><span class="grow"></span>
      <span class="net-pn"><a class="btn soft ${prev ? "" : "off"}" ${prev ? `href="${href(prev.id)}"` : 'aria-disabled="true"'} aria-label="上一组">${I.left}</a><a class="btn soft ${next ? "" : "off"}" ${next ? `href="${href(next.id)}"` : 'aria-disabled="true"'} aria-label="下一组">${I.right}</a></span></div>
    <div class="scroll net-body"><div class="net-tip">${I.spark}<p>${mixHTML(g.tip)}</p></div>
      <div class="net-ms2">${g.members.map((m) => memberHTML(g, m)).join("")}</div>
      <div class="net-foot">${g.pick.length ? `<button class="btn primary xl" data-act="net-run" data-id="${esc(g.id)}">${I.target}考考我（${g.pick.length} 题）</button>${doneHTML(g)}` : ""}<span class="muted">AI 写的，另一个 AI 检查过；声音是合成的。</span></div></div></section></div>`;
  N.off = onKey((e) => {
    if (!$(".net-body")?.isConnected) return false;
    const k = e.key, to = k === "[" || k === "ArrowLeft" ? prev : k === "]" || k === "ArrowRight" ? next : null;
    if (to) { e.preventDefault(); location.hash = href(to.id); return true; }
    if (k === "Enter" && g.pick.length) { e.preventDefault(); run(g); return true; }
    if (k === "Escape") { location.hash = `#net/${g.t}`; return true; }
    return ["[", "]", "ArrowLeft", "ArrowRight"].includes(k);
  }, 1);
}

// ---------- 考考我 ----------
const save = (q, res) => store.update((S) => {
  const g = net().byId.get(q.id.slice(4)), key = q.id, id = String(g.at || g.id), old = S.quiz[key]?.id === id ? S.quiz[key].res : {};
  S.quiz[key] = { id, n: g.pick.length, res: { ...old, [q.n]: { l: res.l, a: res.a } }, at: Math.max(Date.now(), (S.quiz[key]?.at || 0) + 1) };
});
const run = (g) => startRun(runOf(g), { title: g.name, back: href(g.id), backName: "回到这一组", save });
Object.assign(ACTS, {
  "net-run": (b) => run(net().byId.get(b.dataset.id)),
  "net-mix": () => { const list = mixRun(N.list, store.S.quiz); if (!list.length) return toast("这里还没有题"); startRun(list, { title: `${NAME[N.t]} · 随机`, back: `#net/${N.t}`, backName: `回${NAME[N.t]}`, save }); },
  "net-scope": (b) => { ls.set("n1jp.nscope", b.dataset.v); $$("[data-act=net-scope]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); $(".net-list").innerHTML = listHTML(); },
  "net-level": (b) => { ls.set("n1jp.nlevel", b.dataset.v); $$("[data-act=net-level]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); $(".net-count").textContent = N.count(); $(".net-list").innerHTML = listHTML(); },
  // 打开那一篇语法步里的那一个
  "net-gram": (b) => { const u = b.dataset.unit, i = Number(b.dataset.id.match(/-g(\d+)$/)?.[1]) - 1; sessionStorage.setItem(`n1jp.gram.${u}`, String(Math.max(0, i))); location.hash = `#unit/${encodeURIComponent(u)}/gram`; },
  "word-open": (b) => openWord(b.dataset.id),
  "word-close": () => $("#wsheet").close(),
});

// ---------- 单词卡、语法点上的提示 ----------
export function moreHTML(unit, id, ja) {
  const m = moreText(wordGroups(ja), ja, seenOf(unit, id));
  if (!m) return "";
  const text = m.kind === "mix" ? `和 <span lang="ja">${m.mates.map(esc).join("、")}</span>${m.rest ? " 等" : ""} 比一比` : `别处出现过 ${m.n} 次`;
  return `<button class="form wmore" data-act="word-open" data-id="${esc(id)}">${I.link}<span>${text}</span></button>`;
}
export function gramMoreHTML(id) {
  const gs = gramGroups(id);
  return gs.length ? `<div class="gmore"><span class="muted">意思相近的放在一起看</span>${gs.map((g) => `<a class="form" href="${href(g.id)}">${I.link}<span>${esc(g.name)}</span></a>`).join("")}</div>` : "";
}

// ---------- 点开一个单词 ----------
const srcTag = (t) => `<span class="tag">${esc(t)}</span>`;
function sheetHTML(p, b, id) {
  const ja = plain(b.rich), d = p.find(b), groups = wordGroups(ja), s = seenOf(p.unit.id, id) || {}, me = bare(ja);
  const others = (s.course || []).map((x) => ({ ...x, tag: `${unitName(x.unit)}课文` })).concat((s.use || []).map((x) => ({ ...x, tag: `${unitName(x.unit)}「用」` })));
  const line = (x, say) => `<li><p class="ja" lang="ja">${richHTML(x.ja)}${say}</p><p class="muted">${mixHTML(x.zh)}${srcTag(x.tag)}</p></li>`;
  return `<div class="ws-head"><div><h2 class="ja" lang="ja">${richHTML(b.rich)}</h2>${b.kana ? pitchOf(b) : ""}</div>${data.hasTimes(d, "j") ? `<button class="say" data-say="${esc(d.id)}" data-clip="${esc(pl.clipKey(data.readFile(d), d.js, d.je))}" aria-label="听${data.voiceName(d)}" title="${data.voiceName(d)}">${I.sound}</button>` : ""}<span class="grow"></span><button class="tbtn" data-act="word-close" aria-label="关闭">${I.x}</button></div>
    <div class="ws-body"><div class="ws-zh">${mixHTML(b.zh)}${b.pos ? `<span class="pos">${mixHTML(b.pos)}</span>` : ""}</div>${formsHTML(d)}${b.mem?.length ? `<p class="mem">记法：<span>${mixHTML(b.mem)}</span></p>` : ""}${marks(id, true)}
    ${groups.map((g) => `<section><h3>容易混：${esc(g.name)}</h3><p>${mixHTML(g.tip)}</p><ul class="ws-ms">${g.members.map((m) => `<li ${bare(m.ja) === me ? 'class="me"' : ""}><b class="ja" lang="ja">${esc(m.ja)}</b><span>${mixHTML(m.diff)}</span></li>`).join("")}</ul><a class="btn soft" href="${href(g.id)}">看例句、考考我${I.right}</a></section>`).join("")}
    ${others.length ? `<section><h3>别的地方也出现过</h3><ul class="ws-ex">${others.map((x) => line(x, x.at ? sayBtn(x.f, x.at, "这一句") : "")).join("")}</ul></section>` : ""}
    ${s.real?.length ? `<section><h3>实际会这么说</h3><ul class="ws-ex">${s.real.map((x) => line({ ...x, tag: x.title || x.src }, "")).join("")}</ul></section>` : ""}
    ${groups.length || others.length || s.real?.length ? "" : `<p class="muted">这个词没有容易混的，别处也还没出现过。</p>`}</div>`;
}
export async function openWord(id) {
  const u = pl.info(lessonOfCard(id))?.unit, dlg = $("#wsheet");
  if (!u) return;
  const p = data.cachedUnit(u.id) || await data.loadUnit(u);
  await loadSeen(u.id);
  const b = p.words.find((x) => p.idOf(x) === id);
  if (!b) return toast("现在读不到这个词");
  dlg.innerHTML = sheetHTML(p, b, id);
  if (!dlg.open) dlg.showModal();
  $(".ws-body", dlg).scrollTop = 0;
}
addEventListener("hashchange", () => $("#wsheet")?.close());
document.addEventListener("click", (e) => { if (e.target.id === "wsheet") e.target.close(); else if (e.target.closest("#wsheet a")) $("#wsheet").close(); }); // 点外面关掉
$("#wsheet")?.addEventListener("close", () => { pl.stopClip(); syncMarks(); });
