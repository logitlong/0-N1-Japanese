// 进阶测验：AI 用学过的内容现出的卷子；错题本：做错的题，可以重做，也可以让 AI 换个说法再出一道
import * as store from "./store.js";
import * as pl from "./player.js";
import * as data from "./data.js";
import { stamp } from "./merge.js";
import { plain } from "./content.js";
import { richHTML, mixHTML } from "./rich.js";
import { api } from "./api.js";
import { micOn, micOff, recording } from "./mic.js";
import { sayBtn } from "./use.js";
import { shortName } from "./use-core.js";
import { exact, splitBlank, isRight, nextOf, scoreOf, wrongAfter, wrongList, afterAsk } from "./quiz-core.js";
import { $, I, esc, ls, ACTS, PAGES, onKey, isOn, toast } from "./ui.js";

const KIND = { choice: "选一个", listen: "听一听", zh2ja: "用日语说", fill: "填空", qa: "回答问题" };
const LEVEL = { good: "对了", ok: "基本对", bad: "不对", skip: "记下来，下次再考" };
const again = () => window.dispatchEvent(new Event("n1jp:render"));
const here = (tab) => location.hash.slice(1).split("/")[0] === tab;
export const quizHref = (key) => `#quiz/${encodeURIComponent(key)}`;
export function rangeName(key) {
  if (key === "started") return "学过的全部";
  const u = pl.unit(key);
  return u ? `${pl.unitName(u)} ${data.titleText(u)}` : `${data.catalog.levels.find((v) => v.id === key)?.name || key} 学过的`;
}

// ---------- 卷子 ----------
const papers = new Map();
async function loadPaper(id) {
  if (!papers.has(id)) { const p = await store.loadJSON(`data/quiz/${id}.json`, id).catch(() => null); if (!p) return null; papers.set(id, p); }
  return papers.get(id);
}
// 手机上：电脑出好的卷子都在目录里，取这个范围最新的一张
export async function savedPaper(key) {
  const list = await store.loadJSON("data/quiz/index.json", store.LATEST).catch(() => null);
  const last = (Array.isArray(list) ? list : []).findLast((p) => p.key === key);
  return last ? { making: "", error: "", id: last.id } : null;
}
const rec = (key) => store.S.quiz[key];
const saveQuiz = (key, v) => store.update((S) => { S.quiz[key] = { ...v, at: stamp(S.quiz[key]?.at) }; });
const jobs = new Map(); // key 或 “v:题号” → { making, error, id }，本机服务说的
async function ask(key, make) {
  const m = key.match(/^v:(.+)\/(\d+)$/);
  let j;
  if (make && !store.LOCAL) await store.syncNow(); // 刚学的先传上去，出题时才用得上
  try { j = make ? await api(m ? "/api/quiz/variant" : "/api/quiz/make", m ? { id: m[1], n: Number(m[2]) } : { key }) : await api(`/api/quiz?key=${encodeURIComponent(key)}`); }
  catch (e) { j = { making: "", error: e.message, id: "" }; }
  const was = jobs.get(key);
  jobs.set(key, j);
  clearTimeout(was?.t);
  if (j.making) j.t = setTimeout(() => ask(key), 2500);
  // 出好了：不在这一页也说一声
  if (was?.making && !j.making) {
    if (!here(m ? "wrong" : "quiz") && !j.error) toast(m ? "换了说法的题出好了，在错题本里" : "卷子出好了，在复习里");
  }
  const el = $("#qmaking"); // 只换进度那几个字，别的不重画
  const what = afterAsk(was, j, make, el?.dataset.k === key);
  if (what === "text") el.textContent = j.making; else if (what) redrawFor(key, !!m);
  return j;
}
const redrawFor = (key, variant) => { if (variant ? here("wrong") : here("quiz") || (here("review") && !jobs.get(key).making)) again(); };
// 复习页上的那张卡用：做到哪了
export function quizState(key) {
  const r = rec(key), p = r && papers.get(r.id), n = p?.items.length || r?.n || 0, j = jobs.get(key);
  return { making: j?.making || "", n, done: Object.keys(r?.res || {}).length, right: scoreOf(r?.res) };
}
export const wrongCount = () => wrongList(store.S.wrong).length;

// ---------- 做题 ----------
let Q = null; // { list: [{ id, n, item, f, of }], i, res: 第几题 → 结果, T, save(i, res), body, end() }
const fresh = () => ({ text: "", mode: "type", state: "", error: "", self: false });
const cur = () => Q.list[Q.i];
const speakIt = (q, k = "at") => q.f && q.item[k] && pl.playClip(q.f, q.item[k][0], q.item[k][1], "测验");
const say = (q, k, label) => (q.f && q.item[k] ? sayBtn(q.f, q.item[k], label) : "");
const ja = (rich, cls = "") => `<span class="ja ${cls}" lang="ja">${richHTML(rich)}</span>`;
function sentenceHTML(it, filled) { // 有空的句子；做完以后把答案填进去
  const [a, b] = splitBlank(it.q), ans = it.t === "choice" ? it.options[it.answer] : it.answer;
  return `<p class="qq ja" lang="ja">${richHTML(a)}<span class="gap ${filled ? "on" : ""}">${filled ? richHTML(ans) : ""}</span>${richHTML(b)}</p>`;
}
const answerOf = (it) => (it.t === "choice" || it.t === "fill" ? it.full : it.ja);
function askHTML(q, res) {
  const it = q.item;
  if (it.t === "choice") return `${sentenceHTML(it, !!res)}${res ? `<p class="muted">${esc(it.zh)}${say(q, "at", "这一句")}</p>` : ""}`;
  if (it.t === "fill") return `${sentenceHTML(it, !!res)}<p class="muted">${esc(it.zh)}${res ? say(q, "at", "这一句") : ""}</p>${it.base && !res ? `<p class="qhint">用 ${ja(it.base)} 填，注意变形</p>` : ""}`;
  if (it.t === "listen") return res ? `<p class="qq">${ja(it.ja)}${say(q, "at", "这一句")}</p><p class="muted">${esc(it.zh)}</p>` : `<button class="uplay" data-act="q-hear" aria-label="再听一遍">${I.sound}</button><p class="muted">这句话是什么意思？用中文说<kbd>R</kbd></p>`;
  if (it.t === "qa") return `<p class="qq">${ja(it.q)}${say(q, "qAt", "问题")}</p><p class="muted">${esc(it.zh)}</p>`;
  return `<p class="qq zh">${esc(it.zh)}</p>${it.hint && !res ? `<p class="qhint">${mixHTML(it.hint)}</p>` : ""}`;
}
function inputHTML(q) {
  const it = q.item, T = Q.T, on = T.state === "rec", busy = T.state === "stt", judging = T.state === "judging", zh = it.t === "listen";
  if (it.t === "choice") return `<div class="uopts qopts">${it.options.map((o, i) => `<button class="uopt" data-act="q-pick" data-v="${i}"><kbd>${i + 1}</kbd>${ja(o)}</button>`).join("")}</div>`;
  if (T.self) return `<div class="umodel"><p class="eyebrow">${zh ? "意思" : "参考答案"}</p><p class="ja" lang="${zh ? "zh-CN" : "ja"}">${zh ? esc(it.zh) : richHTML(it.t === "fill" ? it.answer : it.ja)}</p></div>
    <div class="usaid"><span class="muted">你的回答</span><p>${esc(T.text)}</p></div><p class="muted">${esc(T.error)}自己对一下，意思到了就算对。</p>
    <div class="uact"><span class="grow"></span><button class="btn soft" data-act="q-self" data-v="bad">没说对</button><button class="btn primary" data-act="q-self" data-v="good">说对了</button></div>`;
  return `<div class="uans"><div class="usay-row">${store.ai.on ? `<button class="umic ${on ? "on" : ""}" data-act="q-mic" ${busy || judging ? "disabled" : ""} aria-label="${on ? "说完了" : "开始说"}">${busy ? `<i class="spin"></i>` : on ? I.stop : I.mic}</button>` : ""}
      <textarea id="qtext" lang="${zh ? "zh-CN" : "ja"}" rows="2" aria-label="你的回答" placeholder="${it.t === "fill" ? "只写空里的部分" : store.ai.on ? `点麦克风${zh ? "用中文" : ""}说，也能打字` : "在这里打字"}" ${on || busy || judging ? "disabled" : ""}>${esc(T.text)}</textarea></div>
    ${T.error ? `<p class="warn" role="alert">${esc(T.error)}</p>` : ""}
    <div class="uact"><p class="umicnote" role="status">${on ? `正在录 <b id="mictime">0:00</b>，说完再点一下` : busy ? "正在变成文字…" : judging ? "AI 正在看…" : ""}</p><span class="grow"></span><button class="btn quiet" data-act="q-skip" ${judging ? "disabled" : ""}>不会，看答案</button><button class="btn primary" data-act="q-send" ${T.text.trim() && !on && !busy && !judging ? "" : "disabled"}>${judging ? `<i class="spin"></i>` : ""}提交<kbd>回车</kbd></button></div></div>`;
}
function resultHTML(q, res) {
  const it = q.item, zh = it.t === "listen", mine = it.t === "choice" ? "" : res.a, better = res.better && plain(res.better).trim() !== String(res.a).trim() ? res.better : null;
  const opts = it.t === "choice" ? `<div class="uopts qopts">${it.options.map((o, i) => `<button class="uopt ${i === it.answer ? "right" : i === res.a ? "wrong" : ""}" disabled><kbd>${i + 1}</kbd>${ja(o)}${i === it.answer ? I.check : i === res.a ? I.x : ""}</button>`).join("")}</div>` : "";
  return `${opts}<div class="ures ${isRight(res) ? "" : "bad"}"><p class="ulevel">${isRight(res) ? I.check : I.undo}<b>${LEVEL[res.l]}</b></p>
      ${res.say ? `<p class="usay">${mixHTML(res.say)}</p>` : ""}
      ${mine ? `<div class="usaid"><span class="muted">你的回答</span><p class="ja" lang="${zh ? "zh-CN" : "ja"}">${esc(mine)}</p></div>` : ""}
      ${better ? `<div class="ubetter"><span class="muted">更自然的说法</span><p class="ja" lang="ja">${richHTML(better)}</p></div>` : ""}
      ${it.t === "zh2ja" || it.t === "qa" ? `<div class="umodel"><p class="eyebrow">${it.t === "qa" ? "示范回答" : "参考答案"}</p><p class="ja" lang="ja">${richHTML(it.ja)}${say(q, "at", "参考答案")}</p>${it.jaZh ? `<p class="muted">${esc(it.jaZh)}</p>` : ""}</div>` : ""}
      ${it.note ? `<p class="qnote"><span class="muted">考的是</span>${it.targets.map((x) => `<span class="uchip" lang="ja">${esc(shortName({ t: x.t, ja: x.name }))}</span>`).join("")}<span>${mixHTML(it.note)}</span></p>` : ""}</div>`;
}
function draw(play) {
  if (!Q?.body.isConnected) return;
  if (Q.i < 0 || Q.i >= Q.list.length) return Q.end();
  const q = cur(), res = Q.res[Q.i], last = nextOf(Q.list.length, { ...Q.res, [Q.i]: res || 1 }) < 0;
  Q.body.innerHTML = `<div class="qtop"><progress max="${Q.list.length}" value="${Object.keys(Q.res).length}" aria-label="进度"></progress><span class="muted">${Q.i + 1} / ${Q.list.length}</span></div>
    <section class="panel qcard"><p class="eyebrow">${KIND[q.item.t]}${q.of ? " · 换了个说法" : ""}</p><div class="qask ${q.item.t} ${res ? "done" : ""}">${askHTML(q, res)}</div>${res ? resultHTML(q, res) : inputHTML(q)}</section>
    ${res ? `<div class="qfoot"><button class="btn primary xl" data-act="q-next">${last ? "看结果" : "下一题"}<kbd>回车</kbd></button></div>` : ""}`;
  if (play && !res && q.item.t === "listen") speakIt(q);
  if (!res && q.item.t !== "choice" && !Q.T.state && matchMedia("(hover: hover)").matches) { const t = $("#qtext"); t?.focus({ preventScroll: true }); t?.setSelectionRange(t.value.length, t.value.length); }
}
function finish(res) {
  const q = cur(), k = q.of || `${q.id}/${q.n}`;
  Q.res[Q.i] = res;
  Q.save?.(q, res);
  const next = wrongAfter(store.S.wrong[k], { item: q.item, f: q.f, from: q.from, res });
  if (next) store.update((S) => { S.wrong[k] = next; });
  // 考到的单词也记进单词卡：对了算认识，错了会再考
  q.item.targets.filter((x) => x.t === "word").forEach((x) => data.mark(x.id, isRight(res), true));
  pl.addStudy(0, 1);
  draw();
  $(".qcard")?.scrollIntoView({ block: "nearest" });
  if (isOn("flipsay") && q.item.t !== "listen") speakIt(q);
  store.syncNow();
}
async function send() {
  const q = cur(), T = Q.T, text = T.text.trim();
  if (!text || T.state) return;
  if (exact(q.item, text)) return finish({ l: "good", a: text });
  if (!store.ai.on) { T.self = true; T.error = ""; return draw(); }
  T.state = "judging"; T.error = ""; draw();
  try {
    const { level, ...fb } = await api("/api/quiz/judge", { id: q.id, n: q.n, answer: text, mode: T.mode });
    if (Q?.T !== T) return; // 等的时候走开了
    finish({ l: level, a: text, ...fb });
  } catch (e) { T.state = ""; T.self = true; T.error = `AI 现在批不了（${e.message}）。`; if (Q?.T === T) draw(); }
}
Object.assign(ACTS, {
  "q-pick": (b) => { const v = Number(b.dataset.v); finish({ l: v === cur().item.answer ? "good" : "bad", a: v }); },
  "q-send": send,
  "q-skip": () => { micOff(true); finish({ l: "skip", a: "" }); },
  "q-self": (b) => finish({ l: b.dataset.v, a: Q.T.text.trim() }),
  "q-hear": () => speakIt(cur()),
  "q-next": () => { pl.stopClip(); Q.T = fresh(); Q.i = nextOf(Q.list.length, Q.res); draw(true); scrollTo(0, 0); },
  "q-mic": () => {
    if (recording()) return micOff();
    const T = Q.T, set = (v) => { Object.assign(T, v); if (Q?.T === T) draw(); };
    micOn({ lang: cur().item.t === "listen" ? "zh" : "ja", state: (state) => set({ state, error: "" }), fail: (error) => set({ state: "", error }), dropped: () => { T.state = ""; },
      done: (text) => set({ state: "", text: (T.text ? `${T.text} ` : "") + text, mode: "speak" }) });
  },
});
document.addEventListener("input", (e) => {
  if (e.target.id !== "qtext" || !Q) return;
  Q.T.text = e.target.value; if (!Q.T.text) Q.T.mode = "type";
  const b = $('[data-act="q-send"]'); if (b) b.disabled = !Q.T.text.trim();
});
document.addEventListener("keydown", (e) => { if (e.target.id === "qtext" && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
onKey((e) => {
  if (!Q?.body.isConnected || !$(".qcard", Q.body)) return false;
  const res = Q.res[Q.i], it = cur().item, k = e.key.toLowerCase();
  const go = () => { e.preventDefault(); return true; };
  if (res && (k === "enter" || e.code === "Space")) { if (!e.repeat) ACTS["q-next"](); return go(); }
  if (k === "r" && (res || it.t === "listen")) { speakIt(cur()); return go(); }
  if (!res && it.t === "choice" && /^[1-4]$/.test(k)) { if (k > it.options.length) return go();  ACTS["q-pick"]({ dataset: { v: Number(k) - 1 } }); return go(); }
  return !res && e.code === "Space" ? go() : false; // 做题时空格不去碰播放器
}, 1);
addEventListener("hashchange", () => { micOff(true); if (Q) Q.T = fresh(); });

const head = (back, title, extra = "") => `<div class="dtitle"><a class="goback" href="${back}" aria-label="回复习">${I.left}</a><h1>${title}</h1>${extra}</div>`;
const making = (key, text) => `<section class="panel qempty"><i class="spin"></i><h2 id="qmaking" data-k="${esc(key)}">${esc(jobs.get(key).making)}</h2><p class="muted">${text}</p></section>`;

PAGES.quiz = async (r, alive, main) => {
  const key = r.a || "started";
  Q = null;
  if (!main.querySelector(".qpage")) main.innerHTML = `<div class="loading">正在打开…</div>`;
  let j = !store.ai.on ? null : jobs.get(key)?.making ? jobs.get(key) : await ask(key);
  if (!store.ai.on) j = await savedPaper(key); // 手机上，或者中途连不上了
  if (!alive()) return;
  if (j?.id && j.id > (rec(key)?.id || "")) saveQuiz(key, { id: j.id, res: {} }); // 有新出好的卷子
  const mine = rec(key), paper = mine ? await loadPaper(mine.id) : null;
  if (!alive()) return;
  const tag = paper && !j?.making ? `<span class="tag ai">AI 出的题${paper.checked ? "" : " · 没检查"}</span>` : "";
  main.innerHTML = `<div class="qpage">${head("#review", "进阶测验", `<span class="muted qrange">${esc(rangeName(key))}</span>${tag}`)}<div id="qbody"></div></div>`;
  const body = $("#qbody");
  if (j?.making) { body.innerHTML = making(key, "一个 AI 出题，另一个 AI 先做一遍，做出来不一样的不要。要两三分钟，可以先去学别的，出好了会告诉你。"); return; }
  if (!paper) {
    body.innerHTML = `<section class="panel qempty">${I.spark}<h2>用你学过的词和语法，现出 10 道新题</h2><p class="muted">选词、听力、填空、用日语说、回答问题都有。课文里的原句不会出现，考的是会不会用。</p>
      ${j?.error ? `<p class="warn" role="alert">${esc(j.error)}</p>` : ""}${store.ai.on ? `<button class="btn primary xl" data-act="q-make" data-v="${esc(key)}">${j?.error ? "再试一次" : "出一张卷子"}</button>` : `<p>这个范围还没有卷子。${store.ai.pc ? "现在没连上这台电脑上的 AI，连上以后就能出一张。" : "在电脑上出一张，手机上就能做。"}</p>`}</section>`;
    return;
  }
  const list = paper.items.map((item, n) => ({ id: paper.id, n, item, f: paper.audio, from: rangeName(key) })), res = { ...mine.res };
  Q = { list, res, i: nextOf(list.length, res), T: fresh(), body, save: (q, v) => saveQuiz(key, { ...rec(key), n: list.length, res: { ...rec(key).res, [q.n]: v } }), end: () => paperEnd(key, list, res, j) };
  draw(false);
};
const lineHTML = (q, res) => `<li class="${isRight(res) ? "" : "bad"}">${isRight(res) ? I.check : I.x}<div><p class="ja" lang="ja">${richHTML(answerOf(q.item))}${say(q, "at", "这一句")}</p><p class="muted">${esc(q.item.t === "qa" ? q.item.jaZh : q.item.zh)}</p></div><span class="tag">${KIND[q.item.t]}</span></li>`;
function paperEnd(key, list, res, j) {
  const right = scoreOf(res), bad = wrongCount();
  Q.body.innerHTML = `<section class="panel qend"><div class="qscore"><p class="bignum"><b>${right}</b><span>/ ${list.length} 题对了</span></p><p class="muted">${right === list.length ? "全对，这些都会用了。" : "没对的已经放进错题本。"}</p>${j?.error ? `<p class="warn" role="alert">${esc(j.error)}</p>` : ""}
      <div class="row">${store.ai.on ? `<button class="btn primary" data-act="q-make" data-v="${esc(key)}">换一张新卷子</button>` : ""}${bad ? `<a class="btn soft" href="#wrong">错题本 ${bad} 题</a>` : ""}<a class="btn quiet" href="#review">回复习</a></div></div>
    <ul class="qlist">${list.map((q, i) => lineHTML(q, res[i])).join("")}</ul></section>`;
}
ACTS["q-make"] = (b) => ask(b.dataset.v, true);

// ---------- 错题本 ----------
let tab = 0, redo = null; // redo：要重做的几题
const opened = new Set(); // 点开了答案的，重画以后还开着
document.addEventListener("toggle", (e) => { const k = e.target.closest?.(".witem") && e.target.dataset.k; if (k) opened[e.target.open ? "add" : "delete"](k); }, true);
const askText = (it) => (it.t === "choice" || it.t === "fill" ? `<span class="ja" lang="ja">${richHTML(it.q)}</span>` : it.t === "qa" ? ja(it.q) : it.t === "listen" ? "听一句日语，说出意思" : esc(it.zh));
// 哪几题正在换说法：刷新页面以后接着问，出好的题不会丢
const varying = () => String(ls.get("n1jp.vary") || "").split(" ").filter(Boolean);
const setVary = (k, on) => ls.set("n1jp.vary", [...varying().filter((x) => x !== k), ...(on ? [k] : [])].join(" "));
async function askLost() {
  const lost = varying().filter((k) => !jobs.has(`v:${k}`));
  await Promise.all(lost.map(async (k) => { const j = await ask(`v:${k}`); if (!j.making && !j.id) { jobs.delete(`v:${k}`); setVary(k); } }));
}
PAGES.wrong = async (r, alive, main) => {
  Q = null;
  if (store.ai.on && varying().length) { await askLost(); if (!alive()) return; }
  const all = [wrongList(store.S.wrong), wrongList(store.S.wrong, 1)], list = all[tab];
  const row = (w) => {
    const j = jobs.get(`v:${w.k}`), q = { item: w.item, f: w.f };
    const vary = j?.making ? `<span class="muted qwait"><i class="spin"></i><span>${esc(j.making)}</span></span>` : j?.id ? `<button class="btn primary" data-act="w-new" data-k="${esc(w.k)}">出好了，做一做</button>` : store.ai.on ? `<button class="btn quiet" data-act="w-vary" data-k="${esc(w.k)}">${I.spark}换个说法出一道</button>` : "";
    return `<li class="panel witem"><p class="eyebrow">${KIND[w.item.t]}<span>${esc(w.from || "")}${w.bad > 1 ? ` · 错了 ${w.bad} 次` : ""}</span></p><p class="wask">${askText(w.item)}</p>
      <details data-k="${esc(w.k)}" ${opened.has(w.k) ? "open" : ""}><summary>看答案</summary><p class="ja" lang="ja">${richHTML(answerOf(w.item))}${say(q, "at", "这一句")}</p><p class="muted">${esc(w.item.t === "qa" ? w.item.jaZh : w.item.zh)}</p>${w.item.note ? `<p class="qnote">${mixHTML(w.item.note)}</p>` : ""}</details>
      ${j?.error ? `<p class="warn" role="alert">${esc(j.error)}</p>` : ""}
      <div class="uact">${vary}<span class="grow"></span><button class="btn quiet" data-act="w-ok" data-k="${esc(w.k)}" data-v="${w.ok ? 0 : 1}">${w.ok ? "放回没掌握" : "我会了"}</button><button class="btn soft" data-act="w-redo" data-k="${esc(w.k)}">重做</button></div></li>`;
  };
  main.innerHTML = `<div class="qpage">${head("#review", "错题本", `<span class="grow"></span><div class="seg" role="group" aria-label="看哪些">${["没掌握", "已掌握"].map((n, i) => `<button data-act="w-tab" data-v="${i}" aria-pressed="${i === tab}">${n}<small>${all[i].length}</small></button>`).join("")}</div>`)}
    ${list.length ? `${!tab && list.length > 1 ? `<div class="row wall-go"><button class="btn primary" data-act="w-all">全部重做一遍</button></div>` : ""}<ul class="wlist">${list.map(row).join("")}</ul>`
      : `<section class="panel qempty">${I.check}<h2>${tab ? "还没有掌握的" : "现在没有错题"}</h2><p class="muted">${tab ? "错题重做对了，就会移到这里。" : "进阶测验里做错的题会放在这里。"}</p><a class="btn soft" href="#review">回复习</a></section>`}</div>`;
};
const asRun = (k) => { const w = store.S.wrong[k], i = k.lastIndexOf("/"); return { id: k.slice(0, i), n: Number(k.slice(i + 1)), item: w.item, f: w.f, from: w.from }; };
// 做一串现成的题：错题重做、语法归类和易混词的“考考我”
export const startRun = (list, o = {}) => { redo = { list, res: {}, ...o }; if (here("redo")) again(); else location.hash = "#redo"; };
const startRedo = startRun;
Object.assign(ACTS, {
  "w-tab": (b) => { tab = Number(b.dataset.v); again(); },
  "w-all": () => startRedo(wrongList(store.S.wrong).map((w) => asRun(w.k))),
  "w-redo": (b) => startRedo([asRun(b.dataset.k)]),
  "w-ok": (b) => { const k = b.dataset.k; store.update((S) => { S.wrong[k] = { ...S.wrong[k], ok: Number(b.dataset.v), at: stamp(S.wrong[k].at) }; }); store.syncNow(); again(); },
  "w-vary": (b) => { setVary(b.dataset.k, true); return ask(`v:${b.dataset.k}`, true); },
  "w-new": async (b) => {
    const k = b.dataset.k, p = await loadPaper(jobs.get(`v:${k}`)?.id);
    if (!p) return toast("这道题现在读不到");
    jobs.delete(`v:${k}`); setVary(k);
    startRedo([{ id: p.id, n: 0, item: p.items[0], f: p.audio, of: k, from: store.S.wrong[k]?.from }]);
  },
});
PAGES.redo = async (r, alive, main) => {
  if (!redo) { location.replace("#wrong"); return; }
  main.innerHTML = `<div class="qpage">${head(redo.back || "#wrong", esc(redo.title || "错题重做"))}<div id="qbody"></div></div>`;
  const { list, res, back, backName, save } = redo;
  Q = { list, res, save, i: nextOf(list.length, res), T: fresh(), body: $("#qbody"), end: () => {
    const right = scoreOf(res);
    Q.body.innerHTML = `<section class="panel qend"><div class="qscore"><p class="bignum"><b>${right}</b><span>/ ${list.length} 题对了</span></p><p class="muted">${back ? (right === list.length ? "全对，分得清了。" : "没对的已经放进错题本。") : right ? "做对的移到“已掌握”了。" : "没关系，留在错题本里，过两天再来。"}</p><div class="row"><a class="btn primary" href="${back || "#wrong"}">${backName || "回错题本"}</a>${back && right < list.length ? `<a class="btn soft" href="#wrong">错题本</a>` : ""}</div></div><ul class="qlist">${list.map((q, i) => lineHTML(q, res[i])).join("")}</ul></section>`;
  } };
  draw(true);
};
