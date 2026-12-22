// 今天：接着学 / 今天复习 / 问候和数字
import * as store from "./store.js";
import * as pl from "./player.js";
import { richHTML } from "./rich.js";
import { dayKey, addDays } from "./srs.js";
import { streak, daySum, currentStep, reviewCounts } from "./steps.js";
import * as data from "./data.js";
import { I, esc, mins, ACTS, PAGES, prefs, opt, isOn } from "./ui.js";
import { dailyView, partDone } from "./use-core.js";
import { askDaily, daily, episodeCard, syncEpisodeCard } from "./use.js";

let next = null; // 点“继续学习”要做的事
const hello = () => { const h = new Date().getHours(); return h < 5 ? "夜深了" : h < 11 ? "早上好" : h < 13 ? "中午好" : h < 18 ? "下午好" : "晚上好"; };
export const unitHref = (u, step) => `#unit/${encodeURIComponent(u.id)}${step ? `/${step}` : ""}`;

// 下一件要做的事
export function nextThing(p) {
  const steps = data.stepsOf(p);
  const step = currentStep(steps);
  if (steps.every((s) => s.complete)) return { step, line: "这一篇的五步都做完了", done: true };
  if (step.key === "listen") {
    const last = pl.lastPosition();
    const unheard = p.info.tracks.filter((t) => !store.S.heard[t.lesson]?.[t.k]);
    const t = (last && unheard.find((x) => x.lesson === last.lesson && x.k === last.k)) || unheard[0];
    const l = pl.info(t.lesson).lesson, f = pl.trackFile(t), pos = store.S.pos[t.lesson];
    const at = pos?.k === t.k ? pos.t : 0;
    return { step, track: t, line: `听${l.kind || ""}${pl.partLabel(l, t.k)}${f?.sec ? `，还剩 ${mins(f.sec - at)}` : ""}` };
  }
  const left = step.total - step.done;
  const line = { text: `看${step.name}，还有 ${left} 句`, words: `背单词，还有 ${left} 个没认识`, gram: left ? `学语法，还有 ${left} 个例句` : "看语法点", drill: `开口练，还有 ${left} 个没练过`, use: ["听一段没听过的对话，答两道题", "用自己的话说一遍", "换个场景说"][!partDone(store.S.use[`${p.info.useId}/listen`], "listen") ? 0 : !partDone(store.S.use[`${p.info.useId}/retell`], "retell") ? 1 : 2] }[step.key];
  return { step, line };
}

ACTS.continue = () => {
  if (!next) return;
  const { p, thing } = next;
  if (thing.track) {
    const { lesson, k } = thing.track;
    if (pl.P.mode === "track" && pl.P.track.lesson === lesson && pl.P.track.k === k) { if (!pl.playing()) pl.toggle(); }
    else pl.playTrack(lesson, k);
  }
  if (thing.step.key === "words") sessionStorage.setItem("n1jp.wview", "card");
  sessionStorage.setItem("n1jp.jump", "1"); // 到了那一步，停在第一个没做的地方
  location.hash = unitHref(p.unit, thing.step.key);
};

// 今天这一集：没编好就过几秒再问一次，编好了自己出来
let timer = 0;
async function drawEpisode(alive) {
  const box = document.getElementById("ep");
  clearTimeout(timer);
  if (!box || !alive()) return;
  const today = dayKey(), auto = isOn("epauto"), view = () => dailyView({ local: store.LOCAL, auto, state: daily.state, last: data.useIndex.daily.at(-1), today });
  const show = () => { const k = view(), html = episodeCard(k, data.useIndex.daily.at(-1)); if (box.dataset.h !== html) { box.dataset.h = html; box.innerHTML = html; } syncEpisodeCard(); return k; };
  if (view() === "ready") return show();
  if (daily.state?.date !== today) await askDaily();
  if (auto && daily.state?.enough && !daily.state.have && !daily.state.making && !daily.state.error) await askDaily(true);
  if (!alive() || !box.isConnected) return;
  if (show() === "making") timer = setTimeout(async () => { await askDaily(); if (daily.state?.have) await data.loadUseIndex(); drawEpisode(alive); }, 4000);
}

PAGES.today = async (r, alive, main) => {
  const u = data.currentUnit();
  if (!u) { main.innerHTML = `<div class="empty"><p>还没有可以学的课。</p></div>`; return; }
  const p = await data.loadUnit(u);
  const started = data.startedLessons();
  const { drills, failed } = await data.drillsFor(started);
  if (!alive()) return;
  const thing = nextThing(p), steps = data.stepsOf(p);
  next = { p, thing };
  const counts = reviewCounts(drills, store.S.cards, { limit: prefs.newPerDay });
  const walkable = drills.some((d) => data.hasTimes(d, "z") && data.hasTimes(d, "j"));
  const today = dayKey(), sec = daySum(store.S.days, today).sec;
  const days = streak(store.S.days, today, addDays);
  const units = pl.unitsOf(u.level.id), done = units.filter(data.heardAll).length;
  // 今日の一句：正在学的课文里挑，一天一换
  const pool = p.sentences.filter((s) => s.rich);
  const s = pool.length ? pool[[...today].reduce((a, c) => a * 31 + c.charCodeAt(0), 0) % 997 % pool.length] : null;
  const sd = s && p.find(s);
  const d = new Date();
  const rows = [["words", "单词"], ["examples", "例句"], ["text", "课文"]];

  main.innerHTML = `<div class="today">
    <section class="panel learn" aria-label="接着学">
      <p class="eyebrow">接着学 · ${esc(pl.unitName(u))}</p>
      <h1 class="jtitle">${data.titleHTML(u, { ruby: true })}</h1>
      <ol class="fivebar">${steps.map((x) => `<li class="${x.complete ? "done" : ""} ${x.key === thing.step.key && !thing.done ? "now" : ""}"><a href="${unitHref(u, x.key)}"><i><b data-w="${x.total ? Math.min(100, Math.round((x.done / x.total) * 100)) : 0}"></b></i><span>${x.name}<small>${x.label}</small></span></a></li>`).join("")}</ol>
      <p class="nextline">${I.right}<span>下一件事：${esc(thing.line)}</span></p>
      <div class="learnfoot"><button class="btn primary xl" data-act="continue">${I.play}继续学习</button><a class="btn quiet" href="${unitHref(u)}">打开这一${u.grouped ? "篇" : "课"}</a></div>
    </section>
    <section class="panel due" aria-label="今天复习">
      <p class="eyebrow">今天复习</p>
      ${counts.all ? `<p class="bignum"><b>${counts.all}</b><span>个等着你</span></p>
      <ul class="counts">${rows.map(([k, n]) => `<li class="${counts[k] ? "" : "zero"}"><span>${n}</span><b>${counts[k]}</b></li>`).join("")}</ul>`
      : `<div class="nodue"><span class="orb">${I.check}</span><p>${drills.length ? "今天的复习做完了" : "还没有要复习的"}</p><p class="muted">${drills.length ? "明天到期的会自己出现。" : failed ? "有些课的练习现在读不到。" : "听过或练过一课，就会排到这里。"}</p></div>`}
      <div class="duefoot">${counts.all ? `<button class="btn soft" data-act="run-today">${I.repeat}去复习</button>` : `<a class="btn soft" href="#review">${I.repeat}去复习</a>`}
        ${walkable ? `<button class="btn quiet" data-act="walk-today">${I.walk}走路练</button>` : ""}</div>
    </section>
    <div id="ep"></div>
    <section class="panel banner" aria-label="今天的记录">
      <div class="hello"><p class="greet"><b>${hello()}</b><span>${d.getMonth() + 1} 月 ${d.getDate()} 日 · 星期${"日一二三四五六"[d.getDay()]}</span></p>
        ${s ? `<blockquote><p class="eyebrow">今日の一句</p><p class="quote ja" lang="ja">${richHTML(s.rich)}${data.hasTimes(sd, "j") ? `<button class="say" data-act="hear" data-id="${esc(sd.id)}" aria-label="听原声">${I.sound}</button>` : ""}</p>${s.zh?.length ? `<p class="muted">${richHTML(s.zh)}</p>` : ""}</blockquote>` : ""}</div>
      <div class="stats">
        <div class="goal"><b>${Math.floor(sec / 60)}<i> / ${opt("goal")} 分钟</i></b><span>${sec / 60 >= Number(opt("goal")) ? "今天的目标完成了" : "今天的目标"}</span><progress max="${opt("goal")}" value="${Math.min(Number(opt("goal")), Math.floor(sec / 60))}" aria-label="今天的目标"></progress></div>
        <div><b>${days}<i> 天</i></b><span>连续学习</span></div>
        <div><b>${done}<i>/${units.length}</i></b><span>${esc(u.level.name)}学完的${u.grouped ? "篇" : "课"}</span></div>
        <a href="#record">${I.calendar}<span>学习日历</span>${I.right}</a>
      </div>
    </section></div>`;
  main.querySelectorAll("[data-w]").forEach((el) => el.style.setProperty("width", `${el.dataset.w}%`));
  drawEpisode(alive);
};
