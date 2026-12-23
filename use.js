// 用：听一段没听过的 → 用自己的话说一遍 → 换个场景说。「今天这一集」也用这里的画法
import * as store from "./store.js";
import * as pl from "./player.js";
import * as data from "./data.js";
import { plain } from "./content.js";
import { stamp } from "./merge.js";
import { dayKey } from "./srs.js";
import { richHTML, mixHTML } from "./rich.js";
import { hide, marks } from "./render.js";
import { UNIT_PARTS, partDone, gramName, shortName, gramZh, splitUsed, useDone } from "./use-core.js";
import { openLyrics } from "./lyrics.js";
import { api } from "./api.js";
import { micOn, micOff, recording } from "./mic.js";
import { $, $$, I, esc, clock, ls, ACTS, PAGES, onKey, prefs, toast, seg, reduced } from "./ui.js";

let V = null;       // 正在看的 { id, doc, part, task, box, draw }
const drafts = {};  // 还没交的回答 key → { text, mode, state, error, show }
const key = (part) => `${V.id}/${part}`;
const rec = (k) => store.S.use[k];
const draft = (k) => (drafts[k] ||= { text: "", mode: "type", state: "", error: "", model: false, again: false });
const save = (k, v) => { store.update((S) => { S.use[k] = { ...v, at: stamp(S.use[k]?.at) }; }); store.syncNow(); };
const { blindOf } = data;

// ---------- 一段对话 ----------
const itemsOf = (doc) => new Map(doc.items.map((x) => [x.id, x]));
const lineRich = (doc, l, by) => splitUsed(l.ja, l.uses.map((id) => by.get(id)).filter(Boolean)).map((p) => (p.hit ? `<b class="hit" title="${esc(p.hit.zh)}">${richHTML(p.rich)}</b>` : richHTML(p.rich))).join("");
export const sayBtn = (f, at, label) => `<button class="say" data-act="uhear" data-f="${esc(f)}" data-s="${at[0]}" data-e="${at[1]}" data-clip="${esc(pl.clipKey(f, at[0], at[1]))}" aria-label="听${esc(label)}">${I.sound}</button>`;
ACTS.uhear = (b) => pl.playClip(b.dataset.f, Number(b.dataset.s), Number(b.dataset.e), "对话");
const aiTag = (doc) => `<span class="tag ai" title="${doc.checked ? "一个 AI 写，另一个 AI 检查过。声音是电脑合成的" : "还没有经过另一个 AI 检查"}">AI 编的${doc.checked ? "" : " · 没检查"}</span>`;

function heroHTML(doc, id) {
  const { A, B } = doc.roles, blind = blindOf(id);
  return `<section class="uhero"><button class="uplay" data-act="uplay" aria-label="播放">${I.play}</button>
    <div class="uhtext"><h2 class="ja" lang="ja">${richHTML(doc.title)}</h2><p class="muted">${esc(doc.titleZh)}</p><p class="muted">${esc(A.name)}（${esc(A.zh)}）和 ${esc(B.name)}（${esc(B.zh)}）· ${clock(doc.audio.sec)}</p></div>
    ${blind ? `<p class="uhint">先听一两遍，把两道题答完，文字就会出来。</p>` : `<button class="btn soft usong" data-act="usong">${I.lyric}像歌词一样听</button>`}</section>`;
}
function quizHTML(doc, id) {
  const r = rec(`${id}/listen`), pick = r?.pick || [];
  return `<section class="uquiz" aria-label="听懂了吗">${doc.questions.map((q, i) => {
    const p = pick[i], done = p != null;
    return `<div class="uq"><p class="uqt"><span class="no">${i + 1}</span>${esc(q.q)}</p>
      <div class="uopts">${q.options.map((o, j) => `<button class="uopt ${done ? (j === q.answer ? "right" : j === p ? "wrong" : "") : ""}" data-act="upick" data-q="${i}" data-v="${j}" ${done ? "disabled" : ""}><span>${esc(o)}</span>${done && (j === q.answer || j === p) ? (j === q.answer ? I.check : I.x) : ""}</button>`).join("")}</div>
      ${done ? `<p class="uwhy">${p === q.answer ? "听对了。" : "没听对。"}${esc(q.why)}${q.line != null ? `<button class="linkbtn" data-act="uline" data-v="${q.line}">${I.sound}听这一句</button>` : ""}</p>` : ""}</div>`;
  }).join("")}${partDone(r, "listen") ? `<button class="linkbtn quiet" data-act="uredo">${I.undo}盖上文字，重新听一遍</button>` : ""}</section>`;
}
const scriptHTML = (doc, by) => `<section class="uscript ${hide()}" aria-label="对话的文字">${doc.lines.map((l, i) => `<div class="uln who${l.who}" data-act="uline" data-v="${i}" role="button" tabindex="0"><span class="who">${esc(doc.roles[l.who].name.replace(/さん$/, ""))}</span><div><p class="ja" lang="ja">${lineRich(doc, l, by)}</p><p class="zh">${esc(l.zh)}</p></div></div>`).join("")}</section>`;
function usedHTML(doc) {
  const inTalk = new Set(doc.lines.flatMap((l) => l.uses)), list = doc.items.filter((x) => inTalk.has(x.id));
  const row = (x) => `<li><span class="ja" lang="ja">${esc(shortName(x))}${x.kana && x.kana !== x.ja ? `<small>${esc(x.kana)}</small>` : ""}</span><span class="muted">${esc(x.t === "gram" ? gramZh(x) : x.zh)}</span>
    ${V.id.startsWith("daily/") ? `<a class="from" href="#unit/${encodeURIComponent(x.unit)}/${x.t === "gram" ? "gram" : "words"}">第 ${x.no} 篇${x.why === "没记住" ? " · 没记住" : ""}</a>` : ""}${x.t === "word" ? marks(x.id, true) : ""}</li>`;
  return `<section class="uused" aria-label="用上的说法"><h3>用上了你学过的 ${list.length} 个</h3><ul>${list.map(row).join("")}</ul>
    ${doc.extra.length ? `<h3>新见到的</h3><ul>${doc.extra.map((x) => `<li><span class="ja" lang="ja">${esc(x.ja)}${x.kana && x.kana !== x.ja ? `<small>${esc(x.kana)}</small>` : ""}</span><span class="muted">${esc(x.zh)}</span></li>`).join("")}</ul>` : ""}</section>`;
}
function listenHTML(doc, id) {
  const blind = blindOf(id);
  return `<div class="ugrid ${blind ? "blind" : ""}"><div class="umain">${heroHTML(doc, id)}${blind ? "" : scriptHTML(doc, itemsOf(doc))}</div><div class="uside">${quizHTML(doc, id)}${blind ? "" : usedHTML(doc)}</div></div>`;
}
const isMine = () => { const L = pl.P.lyric; return V && L && L.queue[L.ti]?.useId === V.id; };
const play = (line) => {
  if (isMine() && pl.P.mode === "lyric") { if (line == null) return pl.toggle(); return pl.lyricTap(line); }
  const t = data.useItem(V.doc, V.id);
  pl.playLyric([t], { meta: { what: "use", scope: V.id, unit: V.doc.unit }, si: line == null ? 0 : Math.max(0, t.slots.findIndex((s) => s.i === line)) });
};
ACTS.uplay = () => play();
ACTS.uline = (b) => play(Number(b.dataset.v));
ACTS.usong = () => openLyrics({ what: "use", scope: V.id, unit: V.doc.unit ? pl.unit(V.doc.unit) : null, start: true });
ACTS.upick = (b) => {
  const k = key("listen"), q = Number(b.dataset.q), pick = V.doc.questions.map((_, i) => rec(k)?.pick?.[i] ?? null);
  pick[q] = Number(b.dataset.v);
  save(k, { pick, ok: pick.filter((p, i) => p === V.doc.questions[i].answer).length });
  pl.addStudy(0, 1);
  const full = pick.every((x) => x != null);
  redraw();
  if (full) $(".uscript")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
};
ACTS.uredo = () => { save(key("listen"), { pick: [] }); redraw(); };
// 正在放哪一句
export function syncUse() {
  if (!V?.box?.isConnected) return;
  const mine = isMine(), on = mine && pl.P.mode === "lyric" && pl.playing(), btn = $(".uplay", V.box);
  if (btn && btn.dataset.on !== String(on)) { btn.dataset.on = on; btn.innerHTML = on ? I.pause : I.play; btn.setAttribute("aria-label", on ? "暂停" : "播放"); }
  const L = pl.P.lyric, i = mine ? L.queue[L.ti].slots[L.si]?.i : -1;
  $$(".uln", V.box).forEach((el) => el.classList.toggle("cur", Number(el.dataset.v) === i && (on || L?.t > 1)));
}

// ---------- 开口说 ----------
const LEVEL = { good: "说得好", ok: "听得懂，还能更好", bad: "再试一次" };
function answerHTML(k, { ask, model, modelAt, modelZh }) {
  const r = rec(k), d = draft(k), doc = V.doc, sample = `<div class="umodel"><p class="eyebrow">示范（只是一种说法）</p><p class="ja" lang="ja">${richHTML(model)}${sayBtn(doc.audio.x, modelAt, "示范")}</p><p class="zh muted">${esc(modelZh)}</p></div>`;
  if (r?.text && !d.again) {
    const by = itemsOf(doc), f = r.fb;
    const chips = (ids) => ids.map((id) => f.names?.[id] || shortName(by.get(id) || { ja: "" })).filter(Boolean).map((n) => `<span class="uchip" lang="ja">${esc(n)}</span>`).join("");
    return `<div class="ures ${r.level || ""}">
      ${f ? `<p class="ulevel">${r.level === "bad" ? I.undo : I.check}<b>${LEVEL[r.level]}</b></p><p class="usay">${mixHTML(f.say)}</p>` : `<p class="ulevel wait">${d.state === "judging" ? `<i class="spin"></i><b>AI 正在看你的回答…</b>` : `${I.clock}<b>还没批</b>`}</p>${d.state === "judging" ? "" : `<p class="muted">${esc(d.error || "回答先存着，在电脑上打开就能让 AI 批。")}</p>`}`}
      <div class="usaid"><span class="muted">你说的</span><p class="ja" lang="ja">${esc(r.text)}</p></div>
      ${f?.fixes?.length ? `<ul class="ufix">${f.fixes.map((x) => `<li><p lang="ja"><s>${richHTML(x.from)}</s>${I.right}<b>${richHTML(x.to)}</b></p><p class="muted">${mixHTML(x.why)}</p></li>`).join("")}</ul>` : ""}
      ${f?.missed?.length ? `<p class="muted">没讲到的：${esc(f.missed.join("；"))}</p>` : ""}
      ${f && plain(f.better) && plain(f.better) !== r.text ? `<div class="ubetter"><span class="muted">更自然的说法</span><p class="ja" lang="ja">${richHTML(f.better)}</p></div>` : ""}
      ${f?.used?.length ? `<p class="uused1"><span class="muted">用上了</span>${chips(f.used)}</p>` : ""}
      ${f?.tip ? `<div class="utip"><span class="muted">这里还可以用 <b lang="ja">${esc(gramName(f.tip.name))}</b></span><p class="ja" lang="ja">${richHTML(f.tip.ja)}</p></div>` : ""}
      ${sample}
      <div class="uact"><button class="btn soft" data-act="uagain" data-k="${k}">${I.undo}再说一次</button>${!f && d.state !== "judging" && store.ai.on ? `<button class="btn primary" data-act="ujudge" data-k="${k}">让 AI 批</button>` : ""}</div></div>`;
  }
  const on = d.state === "rec", busy = d.state === "stt";
  return `<div class="uans">
    <div class="usay-row">${store.ai.on ? `<button class="umic ${on ? "on" : ""}" data-act="umic" data-k="${k}" ${busy ? "disabled" : ""} aria-label="${on ? "说完了" : "开始说"}">${busy ? `<i class="spin"></i>` : on ? I.stop : I.mic}</button>` : ""}
    <textarea id="utext" data-k="${k}" lang="ja" rows="${ask ? 2 : 4}" placeholder="${store.ai.on ? "点麦克风说，也能打字" : "在这里打字"}" ${on || busy ? "disabled" : ""}>${esc(d.text)}</textarea></div>
    ${d.error ? `<p class="warn" role="alert">${esc(d.error)}</p>` : ""}
    <div class="uact">${store.ai.on ? `<p class="umicnote" role="status">${on ? `正在录 <b id="mictime">0:00</b>，说完再点一下` : busy ? "正在变成文字…" : d.text ? "识别错的地方可以直接改" : "点一下麦克风开始说，说完再点一下"}</p>` : ""}<span class="grow"></span>${d.model ? "" : `<button class="btn quiet" data-act="umodel" data-k="${k}">${I.eye}想不出来，看示范</button>`}${r?.text ? `<button class="btn quiet" data-act="uback" data-k="${k}">看上次的点评</button>` : ""}<button class="btn primary" data-act="usend" data-k="${k}" ${d.text.trim() && !on && !busy ? "" : "disabled"}>${store.ai.on ? "交给 AI 看" : "先存着"}</button></div>
    ${d.model ? sample : ""}</div>`;
}
ACTS.umodel = (b) => { draft(b.dataset.k).model = true; redraw(); };
ACTS.uagain = (b) => { Object.assign(draft(b.dataset.k), { text: "", again: true, model: false, error: "" }); redraw(); };
ACTS.uback = (b) => { draft(b.dataset.k).again = false; redraw(); };
ACTS.usend = (b) => send(b.dataset.k);
ACTS.ujudge = (b) => judge(b.dataset.k);
function send(k) {
  const d = draft(k), text = d.text.trim();
  if (!text) return;
  save(k, { text, mode: d.mode, n: (rec(k)?.n || 0) + 1 });
  pl.addStudy(0, 1);
  Object.assign(d, { again: false, error: "", model: false });
  if (store.ai.on) judge(k); else redraw();
}
async function judge(k) {
  const r = rec(k), d = draft(k), i = k.lastIndexOf("/");
  if (d.state === "judging") return;
  d.state = "judging"; d.error = ""; redraw();
  try {
    const { level, ...fb } = await api("/api/use/judge", { id: k.slice(0, i), part: k.slice(i + 1), answer: r.text, mode: r.mode });
    d.state = "";
    if (rec(k)?.text !== r.text) return; // 等的时候又重新说了
    // 用对的词记成认识，用错的记成不认识。语法没有单词卡，只留在点评里
    const isWord = (id) => data.wordIds.has(id);
    fb.names = Object.fromEntries([...fb.used, ...fb.wrong].map((id) => [id, data.itemNames.get(id) || ""]).filter(([, n]) => n));
    save(k, { ...r, level, fb });
    fb.used.filter(isWord).forEach((id) => data.mark(id, true, true));
    fb.wrong.filter(isWord).forEach((id) => data.mark(id, false, true));
    const n = fb.used.filter(isWord).length;
    const m = fb.wrong.filter(isWord).length;
    if (n || m) toast([n && `用对了 ${n} 个词，记成认识了`, m && `用错的 ${m} 个会再考你`].filter(Boolean).join("；"));
  } catch (e) { d.state = ""; d.error = e.message; }
  redraw();
  if (V && k.startsWith(`${V.id}/`)) $(".ures", V.box)?.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
}
ACTS.umic = (b) => {
  const k = b.dataset.k, d = draft(k), set = (v) => { Object.assign(d, v); redraw(); };
  if (recording()) return micOff();
  micOn({
    state: (state) => set({ state, error: "" }), fail: (error) => set({ state: "", error }), dropped: () => { d.state = ""; },
    done: (text) => { set({ state: "", text: (d.text ? `${d.text} ` : "") + text, mode: "speak" }); $("#utext")?.focus(); },
  });
};
document.addEventListener("input", (e) => {
  if (e.target.id !== "utext") return;
  const d = draft(e.target.dataset.k); d.text = e.target.value; if (!d.text) d.mode = "type";
  const b = $('[data-act="usend"]'); if (b) b.disabled = !d.text.trim();
});
document.addEventListener("keydown", (e) => { if (e.target.id === "utext" && e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(e.target.dataset.k); } });

// 旁边放能用上的说法：先放这道题希望用的
function wordsHTML(doc, want = []) {
  const by = itemsOf(doc), w = new Set(want), talk = [...new Set(doc.lines.flatMap((l) => l.uses))].filter((id) => !w.has(id)).map((id) => by.get(id)).filter(Boolean).sort((a, b) => (a.t === b.t ? 0 : a.t === "gram" ? -1 : 1));
  const chip = (x) => `<li><b lang="ja">${esc(shortName(x))}</b><small>${esc(x.t === "gram" ? gramZh(x) : x.zh === x.ja ? x.kana : x.zh)}</small></li>`;
  return `<section class="ubank">${want.length ? `<h3>试着用上</h3><ul class="want">${want.map((id) => by.get(id)).filter(Boolean).map(chip).join("")}</ul>` : ""}<h3>${want.length ? "也可以用" : "可以用上的说法"}</h3><ul>${talk.map(chip).join("")}</ul></section>`;
}
function retellHTML(doc) {
  const d = draft(key("retell")), r = doc.retell;
  return `<div class="ugrid"><div class="umain"><section class="uask"><p class="eyebrow">用自己的话说一遍</p><p class="uzh">${esc(r.zh)}</p><p class="muted">不用一字不差，说清楚就行。${blindOf(V.id) ? `还没听过？<a class="linkbtn" href="${V.href("listen")}">先去听一遍</a>` : ""}</p></section>${answerHTML(key("retell"), { model: r.model, modelZh: r.modelZh, modelAt: r.at })}</div>
    <div class="uside"><section class="ubank"><h3>要讲到的</h3>${d.points ? `<ol class="upoints">${r.points.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : `<button class="btn soft" data-act="upoints">${I.eye}忘了就看一眼</button>`}</section>${wordsHTML(doc)}</div></div>`;
}
ACTS.upoints = () => { draft(key("retell")).points = true; redraw(); };
function taskHTML(doc, i) {
  const t = doc.tasks[i], k = key(`t${i}`), who = doc.roles[t.who]?.name || "";
  const pick = doc.tasks.length > 1 ? `<div class="utabs" role="group" aria-label="场景">${doc.tasks.map((_, j) => { const r = rec(key(`t${j}`)); return `<button data-act="utask" data-v="${j}" aria-pressed="${j === i}">场景 ${j + 1}${partDone(r, "t") && r.fb ? I.check : ""}</button>`; }).join("")}</div>` : "";
  return `<div class="ugrid"><div class="umain">${pick}<section class="uask"><p class="uzh">${esc(t.zh)}</p>
      <div class="ububble"><p class="ja ${hide()}" lang="ja">${richHTML(t.ask)}</p>${sayBtn(doc.audio.x, t.askAt, "对方说的话")}<p class="zh muted">${prefs.zh ? esc(t.askZh) : ""}</p></div><p class="muted">你怎么回答？</p></section>${answerHTML(k, { ask: true, model: t.model, modelZh: t.modelZh, modelAt: t.modelAt })}</div>
    <div class="uside">${wordsHTML(doc, t.want)}</div></div>`;
}
ACTS.utask = (b) => { micOff(true); V.task = Number(b.dataset.v); redraw(); };

// ---------- 学习台里的一步 ----------
const PARTS = [["listen", "听新的"], ["retell", "说一遍"], ["task", "换场景"]];
let onDone = () => {};
export const whenUsed = (fn) => { onDone = fn; };
function redraw() {
  if (!V?.box?.isConnected) return;
  const sc = $(".scroll", V.box), y = sc?.scrollTop || 0, py = scrollY;
  V.draw();
  const now = $(".scroll", V.box); if (now) now.scrollTop = y;
  scrollTo(0, py);
  syncUse(); onDone();
}
export async function useStep(p, box, alive, { foot, unitHref }) {
  const id = p.info.useId, doc = await data.loadUse(id);
  if (!alive()) return;
  if (!doc) { box.innerHTML = `<div class="empty"><p>新内容现在读不到。</p><button class="btn" data-act="reload">再试一次</button></div>`; return; }
  const ok = (part) => partDone(rec(`${id}/${part}`), part);
  const first = !ok("listen") ? "listen" : !ok("retell") ? "retell" : "task";
  const part = PARTS.some(([k]) => k === sessionStorage.getItem(`n1jp.use.${id}`)) ? sessionStorage.getItem(`n1jp.use.${id}`) : first;
  micOff(true);
  V = { id, doc, part, task: Math.max(0, [0, 1, 2].findIndex((i) => !ok(`t${i}`))), box, href: () => "javascript:void 0" };
  V.draw = () => {
    const tick = { listen: ok("listen"), retell: ok("retell"), task: [0, 1, 2].every((i) => ok(`t${i}`)) };
    // 这一段做完了：去下一段还没做的
    const here = V.part === "task" ? `t${V.task}` : V.part, at = UNIT_PARTS.indexOf(here);
    const go = ok(here) && [...UNIT_PARTS.slice(at + 1), ...UNIT_PARTS.slice(0, at)].find((x) => !ok(x));
    const next = go ? `<button class="btn primary" data-act="ugo" data-v="${go}">接着：${/^t/.test(go) ? `场景 ${Number(go[1]) + 1}` : PARTS.find(([k]) => k === go)[1]}${I.right}</button>` : "";
    box.innerHTML = `<section class="panel fill usestep"><div class="bar">${seg("upart", PARTS.map(([k, n], j) => [k, `${tick[k] ? I.check : `<i class="n">${j + 1}</i>`}${n}`]), V.part, "用")}${aiTag(doc)}<span class="grow"></span><div class="toggles"><button class="chip" data-act="ushow" data-v="kana" aria-pressed="${prefs.kana}">假名</button><button class="chip" data-act="ushow" data-v="zh" aria-pressed="${prefs.zh}">中文</button></div></div>
      <div class="scroll">${V.part === "listen" ? listenHTML(doc, id) : V.part === "retell" ? retellHTML(doc) : taskHTML(doc, V.task)}</div>
      <div class="stepfoot">${V.part === "task" && p.info.drillIds.length ? `<a class="btn quiet" href="${unitHref(p.unit, "drill")}">练原句（可选）</a>` : ""}${next || (V.part === "task" ? foot(p, "use") : "")}</div></section>`;
  };
  V.draw(); syncUse();
}
ACTS.ugo = (b) => { const v = b.dataset.v, t = /^t\d/.test(v); if (t) V.task = Number(v[1]); ACTS.upart({ dataset: { v: t ? "task" : v } }); };
ACTS.upart = (b) => { micOff(true); if (b.dataset.v !== "listen" && isMine() && pl.P.mode === "lyric" && pl.playing()) pl.toggle(); /* 要开口了，别再念 */ V.part = b.dataset.v; sessionStorage.setItem(`n1jp.use.${V.id}`, V.part); V.draw(); syncUse(); const sc = $(".scroll", V.box); if (sc) sc.scrollTop = 0; scrollTo(0, 0); };
ACTS.ushow = (b) => { const k = b.dataset.v; ls.set(`n1jp.${k}`, prefs[k] ? "0" : "1"); redraw(); };

// ---------- 今天这一集 ----------
export const daily = { state: null, timer: 0 }; // 本机服务说的：编好没有、编到哪一步
export async function askDaily(make) {
  if (!store.ai.on) return null;
  if (make && !store.LOCAL) await store.syncNow(); // 刚学的先传上去，编的时候才用得上
  try { daily.state = await api(make ? "/api/daily/make" : "/api/daily", make ? {} : undefined); } catch (e) { daily.state = { error: e.message, enough: true }; }
  return daily.state;
}
const dateName = (d) => { const [, m, day] = d.split("-").map(Number); return d === dayKey() ? "今天" : `${m} 月 ${day} 日`; };
export function episodeCard(kind, ep) {
  const wrap = (icon, title, text, act = "") => `<section class="panel epcard ${kind}" aria-label="今天这一集">${icon}<div class="eptext"><p class="eyebrow">今天这一集</p>${title}${text ? `<p class="muted">${text}</p>` : ""}</div><div class="epact">${act}</div></section>`;
  const orb = (x) => `<span class="uplay idle">${x}</span>`;
  if (kind === "ready" || kind === "past") {
    const id = `daily/${ep.date}`, n = useDone(store.S.use, id, ["listen", "t0"]);
    return wrap(`<button class="uplay" data-act="epplay" data-v="${ep.date}" aria-label="播放">${I.play}</button>`, `<h2 class="ja" lang="ja">${richHTML(ep.title)}</h2>`,
      `${esc(ep.titleZh)} · ${clock(ep.sec)}${kind === "past" ? ` · ${dateName(ep.date)}的` : ""}${ep.n ? ` · 用你学过的 ${ep.n} 个说法编的` : ""}`, `<a class="btn ${n === 2 ? "" : "soft"}" href="#episode/${ep.date}">${n === 2 ? `${I.check}做完了` : n ? "接着做" : "听完答两道题"}</a>`);
  }
  if (kind === "making") return wrap(orb(`<i class="spin"></i>`), `<h2>${esc(daily.state?.making || "正在编")}…</h2>`, "用你学过的词编一段新对话，要几分钟，可以先学别的。");
  if (kind === "error") return wrap(orb(I.x), `<h2>今天这一集没编出来</h2>`, esc(daily.state.error), `<button class="btn soft" data-act="epmake">再试一次</button>`);
  if (kind === "offer") return wrap(orb(I.ear), `<h2>用你学过的词，编一段新对话</h2>`, "一个 AI 编，另一个 AI 检查，几分钟就好。", `<button class="btn soft" data-act="epmake">现在编</button>`);
  if (kind === "early") return wrap(orb(I.ear), `<h2>先学完一课</h2>`, "学过的词够了，每天会自动编一段新对话给你听。");
  return "";
}
ACTS.epmake = async () => { await askDaily(true); window.dispatchEvent(new Event("n1jp:render")); };
ACTS.epplay = async (b) => {
  const id = `daily/${b.dataset.v}`, L = pl.P.lyric;
  if (L?.queue[L.ti]?.useId === id && pl.P.mode === "lyric") return pl.toggle();
  const queue = await data.useQueue(id);
  if (queue.length) pl.playLyric(queue, { meta: { what: "use", scope: id } }); else toast("这一集现在读不到");
};
export function syncEpisodeCard() {
  const b = $('.epcard [data-act="epplay"]'); if (!b) return;
  const L = pl.P.lyric, on = L?.queue[L.ti]?.useId === `daily/${b.dataset.v}` && pl.P.mode === "lyric" && pl.playing();
  if (b.dataset.on !== String(on)) { b.dataset.on = on; b.innerHTML = on ? I.pause : I.play; b.setAttribute("aria-label", on ? "暂停" : "播放"); }
}
PAGES.episode = async (r, alive, main) => {
  const list = data.useIndex.daily, ep = list.find((x) => x.date === r.a) || list.at(-1);
  const doc = ep && await data.loadUse(`daily/${ep.date}`);
  if (!alive()) return;
  if (!doc) { main.innerHTML = `<div class="empty"><p>还没有编好的。</p><a class="btn" href="#today">回今天</a></div>`; return; }
  micOff(true);
  V = { id: `daily/${ep.date}`, doc, part: "listen", task: 0, box: main, href: () => "#today" };
  V.draw = () => {
    main.innerHTML = `<div class="episode"><div class="dtitle"><a class="goback" href="#today" aria-label="回今天">${I.left}</a><h1>${dateName(ep.date)}这一集</h1>${aiTag(doc)}<span class="grow"></span><div class="toggles"><button class="chip" data-act="ushow" data-v="kana" aria-pressed="${prefs.kana}">假名</button><button class="chip" data-act="ushow" data-v="zh" aria-pressed="${prefs.zh}">中文</button></div></div>
      <section class="panel usestep"><div class="scroll">${listenHTML(doc, V.id)}</div></section>
      ${blindOf(V.id) ? "" : `<section class="panel usestep"><div class="bar"><h2>轮到你说</h2></div><div class="scroll">${taskHTML(doc, 0)}</div></section>`}
      ${list.length > 1 ? `<section class="panel eplist"><h2>以前的</h2><ul>${list.filter((x) => x !== ep).reverse().slice(0, 30).map((x) => `<li><a href="#episode/${x.date}"><span class="ja" lang="ja">${esc(plain(x.title))}</span><small class="muted">${dateName(x.date)} · ${esc(x.titleZh)} · ${clock(x.sec)}</small>${useDone(store.S.use, `daily/${x.date}`, ["listen"]) ? I.check : ""}</a></li>`).join("")}</ul></section>` : ""}</div>`;
  };
  V.draw(); syncUse();
};
onKey((e) => { // 对话的文字：回车或空格从这一句放
  if ((e.key === "Enter" || e.code === "Space") && e.target.closest?.(".uln")) { e.preventDefault(); play(Number(e.target.closest(".uln").dataset.v)); return true; }
  return false;
}, 1);
addEventListener("hashchange", () => micOff(true));
