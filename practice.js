// 练：先说后对 / 跟读 / 走路练
import * as pl from "./player.js";
import { richHTML, mixHTML } from "./rich.js";
import * as store from "./store.js";
import * as data from "./data.js";
import { cardSession, stopCards, reveal, rate, hearCard, redoWrong, restartCards, undoCard, watchCard, jaSize } from "./cards.js";
import { $, I, esc, ls, ACTS, seg, mix } from "./ui.js";
import { foot, refreshSteps } from "./unit.js";
import { plan } from "./srs.js";

let U = null; // { p, box }
const mode = () => sessionStorage.getItem("n1jp.pmode") || "say";
const picked = (k) => ls.get(`n1jp.${k}`) !== "0";

// 到期的 → 没练过的 → 还没到期的
function unitList(p) {
  const w = picked("pickW"), s = picked("pickS");
  const list = p.drills.filter((d) => (d.type === "word" ? w : s));
  const q = plan(list, store.S.cards, Date.now(), Infinity);
  return [...q.queue, ...list.filter((d) => !q.queue.includes(d))];
}
export const walkItems = (drills) => drills.filter((d) => data.hasTimes(d, "z") && data.hasTimes(d, "j")).map((d) => ({ ...d, path: data.readFile(d) }));
export const followItems = (drills) => drills.filter((d) => data.hasTimes(d, "j")).map((d) => ({ ...d, path: data.readFile(d), follow: true }));

export function drillStep(p, box) {
  U = { p, box };
  draw();
}
function draw() {
  const { p, box } = U;
  if (!box.isConnected) return;
  const m = mode(), words = p.drills.filter((d) => d.type === "word").length, sents = p.drills.length - words;
  const chip = (k, name, n) => (n ? `<button class="chip" data-act="pick" data-v="${k}" aria-pressed="${picked(k)}">${name}<span class="cnt">${n}</span></button>` : "");
  box.innerHTML = `<section class="panel fill drillstep"><div class="bar">${seg("pmode", [["say", "先说后对"], ["follow", "跟读"], ["walk", "走路练"]], m, "练法")}<span class="grow"></span><div class="toggles">${chip("pickW", "单词", words)}${chip("pickS", "句子", sents)}</div></div>
    <div class="scroll" id="drill"></div><div class="stepfoot">${foot(p, "drill")}</div></section>`;
  const el = $("#drill");
  const list = unitList(p);
  if (m === "say") {
    if (!list.length) { el.innerHTML = `<div class="empty"><p>上面至少选一种。</p></div>`; return; }
    cardSession(el, mix(list), { onChange: refreshSteps, done: () => `<button class="btn soft" data-act="again">全部再练一遍</button>` });
    return;
  }
  stopCards();
  drawWalk(el, m, list);
}
export function drawWalk(el, m, list) {
  const w = pl.P.walk, running = pl.P.mode === "walk" && w && !!w.items[0].follow === (m === "follow");
  if (running) {
    const d = w.items[w.i];
    el.innerHTML = `<div class="quiz walking"><div class="flip say-card"><div class="ftop"><progress max="${w.items.length}" value="${w.i + 1}" aria-label="进度"></progress><span class="side">${w.i + 1} / ${w.items.length} · ${m === "follow" ? "跟读" : "走路练"}${d.review ? `<span class="tag">待核对</span>` : ""}</span></div><div class="face"><p class="fzh">${mixHTML(d.zh)}</p>
        ${w.ja || m === "follow" ? `<p class="fja ja ${jaSize(data.textOf(d.ja))}" lang="ja">${richHTML(d.ja)}</p>` : `<p class="fhint">${pl.P.loading ? "正在读音频…" : pl.P.error ? esc(pl.P.error) : "轮到你说了"}</p>`}
        ${m === "follow" ? `<p class="fhint">听完跟着读一遍</p>` : ""}</div></div>
      <div class="fcbtns"><button class="btn round" data-act="walk-step" data-v="-1" aria-label="上一个">${I.prev}</button><button class="btn primary xl" data-act="toggle">${pl.playing() ? `${I.pause}暂停` : `${I.play}继续`}</button><button class="btn round" data-act="walk-step" data-v="1" aria-label="下一个">${I.next}</button></div>
      <button class="btn quiet" data-act="walk-stop">结束</button></div>`;
    watchCard(el.querySelector(".flip"));
    return;
  }
  const items = m === "follow" ? followItems(list) : walkItems(list);
  const [title, text] = m === "follow" ? ["跟读", "听一句，停一会儿给你跟着读，自动接下一句。文字一直看得见。"] : ["走路练", "不用看屏幕：先放中文，停一会儿让你说，再放日语，自动接下一句。锁了屏也接着放。"];
  el.innerHTML = `<div class="intro"><span class="orb">${m === "follow" ? I.lyric : I.walk}</span><h2>${title}</h2><p>${text}</p>
    ${items.length ? `<button class="btn primary xl" data-act="walk-go">${I.play}开始，共 ${items.length} 个</button>` : `<p class="muted">这里还没有能这样练的句子：录音里还没有分好${m === "follow" ? "" : "中文和"}日语的时间。</p>`}</div>`;
  el.dataset.mode = m;
  ACTS["walk-go"] = () => { if (items.length) { pl.startWalk(items); redrawPractice(); } };
}
export function redrawPractice() {
  const el = $("#drill");
  if (el && U?.box.isConnected && mode() !== "say") drawWalk(el, mode(), unitList(U.p));
}
ACTS.pmode = (b) => { sessionStorage.setItem("n1jp.pmode", b.dataset.v); if (pl.P.mode === "walk") pl.stopWalk(); pl.stopClip(); draw(); };
ACTS.pick = (b) => { ls.set(`n1jp.${b.dataset.v}`, picked(b.dataset.v) ? "0" : "1"); if (pl.P.mode === "walk") pl.stopWalk(); draw(); };
ACTS.again = () => restartCards();
ACTS.redo = () => redoWrong();
ACTS.reveal = () => reveal();
ACTS.undo = () => undoCard();
ACTS.rate = (b) => rate(b.dataset.v === "1");
ACTS["hear-zh"] = () => hearCard("z");
ACTS["hear-ja"] = () => hearCard("j");
ACTS["walk-step"] = (b) => pl.walkStep(Number(b.dataset.v));
ACTS["walk-stop"] = () => { pl.stopWalk(); window.dispatchEvent(new Event("n1jp:render")); };
