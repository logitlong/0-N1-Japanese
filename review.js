// 复习：选范围，六张大卡；进去是全屏翻转卡
import * as store from "./store.js";
import * as pl from "./player.js";
import * as data from "./data.js";
import { reviewSet, reviewCounts, wrongOnes } from "./steps.js";
import { cardSession, stopCards } from "./cards.js";
import { walkItems, drawWalk } from "./practice.js";
import { openLyrics } from "./lyrics.js";
import { quizHref, quizState, wrongCount } from "./quiz.js";
import { $, I, esc, ls, ACTS, PAGES, prefs, toast, mix } from "./ui.js";

const scope = () => { try { return JSON.parse(ls.get("n1jp.scope")) || { k: "started" }; } catch { return { k: "started" }; } };
export function scopeLessons(s = scope()) {
  if (s.k === "level") return data.catalog.levels.find((v) => v.id === s.id)?.lessons || [];
  if (s.k === "unit") return pl.unit(s.id)?.lessons || [];
  return data.startedLessons();
}
let R = null; // 当前页面的内容：{ drills, scope }

async function collect() {
  const s = scope(), { drills, failed } = await data.drillsFor(scopeLessons(s));
  data.remember(drills);
  R = { drills, failed, scope: s };
  return R;
}
function quizCard(key) {
  const q = quizState(key), going = q.done && q.done < q.n;
  const text = q.making ? "出好了会告诉你。" : going ? "上次没做完，接着做。" : q.n && q.done ? `上次 ${q.n} 题对了 ${q.right} 题。` : "AI 用你学过的词和语法现出新题，听、说、填、选都有。";
  return `<section class="panel rcard"><p class="eyebrow">${I.spark}进阶测验</p>${going ? `<p class="bignum"><b>${q.done}</b><span>/ ${q.n} 题</span></p>` : `<p class="cardname">${q.making ? `${esc(q.making)}…` : "10 道新题"}</p>`}
    <p class="muted">${text}</p><div class="rfoot"><a class="btn soft" href="${quizHref(key)}">${q.making ? "看进度" : going ? "接着做" : "开始"}</a></div></section>`;
}
PAGES.review = async (r, alive, main) => {
  if (!R) main.innerHTML = `<div class="loading">正在数…</div>`;
  const { drills, failed, scope: s } = await collect();
  if (!alive()) return;
  const counts = reviewCounts(drills, store.S.cards, { limit: prefs.newPerDay });
  const wrong = wrongOnes(drills, store.S.cards), walk = walkItems(reviewSet(drills, store.S.cards, { limit: prefs.newPerDay }).queue);
  const walkList = walk.length ? walk : walkItems(drills);
  const levels = data.catalog.levels.filter((v) => data.readyLevels.has(v.id));
  const unitLevel = s.k === "unit" ? pl.unit(s.id)?.level.id : s.k === "level" ? s.id : data.currentUnit()?.level.id;
  const units = unitLevel ? pl.unitsOf(unitLevel) : [];
  const chip = (k, id, name) => `<button class="chip" data-act="scope" data-k="${k}" data-v="${esc(id || "")}" aria-pressed="${s.k === k && (!id || s.id === id)}">${esc(name)}</button>`;
  const row = (cat, name) => `<button class="pickrow ${cat === "all" ? "main" : ""}" data-act="run" data-v="${cat}" ${counts[cat] ? "" : "disabled"}><span>${name}</span><b>${counts[cat]}</b></button>`;
  const bad = wrongCount();
  const name = s.k === "started" ? "学过的全部" : s.k === "level" ? levels.find((v) => v.id === s.id)?.name || "" : pl.unit(s.id) ? pl.unitName(pl.unit(s.id)) : "";
  main.innerHTML = `<div class="review">
    <div class="rhead"><h1>复习</h1><p class="muted">现在复习的是：${esc(name)}</p></div>
    <div class="scopes">${chip("started", "", "学过的全部")}${levels.map((v) => chip("level", v.id, v.name)).join("")}
      <label class="pickunit"><span class="sr">某一篇</span><select id="scopeunit"><option value="">某一篇…</option>${units.map((u) => `<option value="${esc(u.id)}" ${s.k === "unit" && s.id === u.id ? "selected" : ""}>第 ${u.no} ${u.grouped ? "篇" : "课"} ${esc(data.titleText(u))}</option>`).join("")}</select></label></div>
    <div class="rcards">
      <section class="panel rcard today-card"><p class="eyebrow">${I.repeat}今天要复习</p><p class="bignum"><b>${counts.all}</b><span>个</span></p>
        ${counts.all ? "" : `<p class="muted">${drills.length ? "今天的做完了。" : failed ? "有些课的练习现在读不到。" : s.k === "started" ? "先去听一课，听过的课会出现在这里。" : "这个范围还没有原声句子。"}</p>`}
        <div class="picks">${row("all", "混合")}${row("words", "单词")}${row("examples", "例句")}${row("text", "课文句子")}</div></section>
      ${quizCard(s.k === "started" ? "started" : s.id)}
      <section class="panel rcard"><p class="eyebrow">${I.book}错题本</p><p class="bignum"><b>${bad}</b><span>题</span></p>
        <p class="muted">进阶测验里做错的。能重做，也能让 AI 换个说法再考你。</p>
        <div class="rfoot">${bad || Object.keys(store.S.wrong).length ? `<a class="btn soft" href="#wrong">打开</a>` : `<span class="muted">现在没有。</span>`}</div></section>
      <section class="panel rcard"><p class="eyebrow">${I.x}没说对的</p><p class="bignum"><b>${wrong.length}</b><span>个</span></p>
        <p class="muted">上次没说对、点了“不认识”的都在这里。说对了就移出去。</p>
        <div class="rfoot">${wrong.length ? `<button class="btn soft" data-act="run" data-v="wrong">再练这些</button>` : `<span class="muted">现在没有。</span>`}</div></section>
      <section class="panel rcard"><p class="eyebrow">${I.walk}走路练</p><p class="bignum"><b>${walkList.length}</b><span>个</span></p>
        <p class="muted">先放中文，停一会儿让你说，再放日语。不用看屏幕。</p>
        <div class="rfoot">${walkList.length ? `<button class="btn soft" data-act="walk-review">${I.play}开始</button>` : `<span class="muted">还没有中文和日语都分好时间的句子。</span>`}</div></section>
      <section class="panel rcard"><p class="eyebrow">${I.ear}磨耳朵</p><p class="cardname">像听歌一样</p>
        <p class="muted">课文、单词、例句的朗读连着放，一句一句跟着看。</p>
        <div class="rfoot"><button class="btn soft" data-act="ear" data-v="text">课文</button><button class="btn soft" data-act="ear" data-v="words">单词</button><button class="btn soft" data-act="ear" data-v="examples">例句</button></div></section>
    </div></div>`;
  $("#scopeunit").onchange = (e) => { if (e.target.value) { ls.set("n1jp.scope", JSON.stringify({ k: "unit", id: e.target.value })); PAGES.review(r, alive, main); } };
};
const again = () => window.dispatchEvent(new Event("n1jp:render"));
ACTS.scope = (b) => { ls.set("n1jp.scope", JSON.stringify(b.dataset.k === "started" ? { k: "started" } : { k: b.dataset.k, id: b.dataset.v })); again(); };
ACTS.ear = (b) => {
  const s = scope();
  const unit = s.k === "unit" ? pl.unit(s.id) : s.k === "level" ? pl.unitsOf(s.id)[0] : data.currentUnit();
  openLyrics({ what: b.dataset.v, scope: s.k === "unit" ? "unit" : s.k === "level" ? "level" : "started", unit, start: true });
};

// 进全屏卡片。题目记在本次会话里，刷新后接着做
function enter(kind, list) {
  if (!list.length) return toast("没有要做的");
  data.remember(list);
  sessionStorage.setItem("n1jp.run", JSON.stringify({ kind, list, i: 0, right: 0, wrong: [] }));
  location.hash === "#run" ? again() : (location.hash = "#run");
}
ACTS.run = async (b) => {
  if (!R) await collect();
  const v = b.dataset.v;
  enter(v, mix(v === "wrong" ? wrongOnes(R.drills, store.S.cards) : reviewSet(R.drills, store.S.cards, { cat: v, limit: prefs.newPerDay }).queue));
};
ACTS["run-today"] = async () => {
  const { drills } = await data.drillsFor(data.startedLessons());
  enter("all", mix(reviewSet(drills, store.S.cards, { limit: prefs.newPerDay }).queue));
};
ACTS["walk-review"] = async () => {
  if (!R) await collect();
  const q = walkItems(reviewSet(R.drills, store.S.cards, { limit: prefs.newPerDay }).queue);
  startWalkPage(q.length ? q : walkItems(R.drills));
};
ACTS["walk-today"] = async () => {
  const { drills } = await data.drillsFor(data.startedLessons());
  const q = walkItems(reviewSet(drills, store.S.cards, { limit: prefs.newPerDay }).queue);
  startWalkPage(q.length ? q : walkItems(drills));
};
function startWalkPage(items) {
  if (!items.length) return toast("还没有可以走路练的句子");
  pl.startWalk(items);
  location.hash = "#walk";
}

PAGES.run = async (r, alive, main) => {
  let st = null;
  try { st = JSON.parse(sessionStorage.getItem("n1jp.run")); } catch {}
  if (!st?.list?.length) { location.replace("#review"); return; }
  data.remember(st.list);
  main.innerHTML = `<div class="run"><div class="runhead"><progress id="runbar" max="${st.list.length}" value="${st.i}" aria-label="进度"></progress><button class="btn quiet" data-act="run-exit">${I.x}退出<kbd>Esc</kbd></button></div><div class="runbody" id="runbody"></div></div>`;
  cardSession($("#runbody"), st.list, {
    saved: { i: st.i, right: st.right, wrong: st.wrong }, autoplay: true,
    onProgress: (i) => { const b = $("#runbar"); if (b) b.value = i; },
    onChange: (s) => sessionStorage.setItem("n1jp.run", JSON.stringify({ kind: st.kind, list: s.list, i: s.i, right: s.right, wrong: s.wrong })),
    exit: () => ACTS["run-exit"](),
    done: () => `<button class="btn soft" data-act="run-exit">回复习</button>`,
  });
};
ACTS["run-exit"] = () => { stopCards(); pl.stopClip(); sessionStorage.removeItem("n1jp.run"); R = null; store.syncNow(); location.hash = "#review"; };

PAGES.walk = async (r, alive, main) => {
  if (pl.P.mode !== "walk") { location.replace("#review"); return; }
  main.innerHTML = `<div class="run"><div class="runhead"><span class="grow"></span><button class="btn quiet" data-act="walk-exit">${I.x}结束走路练</button></div><div class="runbody" id="walkbody"></div></div>`;
  drawWalk($("#walkbody"), "walk", []);
  $("#walkbody [data-act=walk-stop]")?.remove();
};
ACTS["walk-exit"] = () => { pl.stopWalk(); location.hash = "#review"; };
export function redrawWalkPage() {
  const el = $("#walkbody");
  if (!el) return;
  if (pl.P.mode !== "walk") return;
  drawWalk(el, "walk", []);
  $("[data-act=walk-stop]", el)?.remove();
}
