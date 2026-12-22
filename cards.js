// 说一说、对一对的大卡：学习台的“先说后对”和复习都用它
import * as store from "./store.js";
import * as pl from "./player.js";
import { richHTML, mixHTML } from "./rich.js";
import { settle } from "./srs.js";
import * as data from "./data.js";
import { I, esc, onKey, isOn } from "./ui.js";

let cur = null;

// 卡片里的字按卡片大小缩放，直到全部放得下；最小 0.6 倍，再放不下才上下翻
export function fitCard(el) {
  const face = el?.querySelector(".face");
  if (!face) return;
  const over = () => face.scrollHeight > face.clientHeight + 1 || face.scrollWidth > face.clientWidth + 1;
  face.classList.remove("more");
  let k = 1;
  el.style.setProperty("--k", k);
  while (over() && k > .6) el.style.setProperty("--k", (k = Math.round((k - .05) * 100) / 100));
  if (over()) { face.classList.add("more"); face.onscroll = () => face.classList.toggle("more", face.scrollTop + face.clientHeight < face.scrollHeight - 8); }
}
const sizes = new ResizeObserver((list) => list.forEach((x) => (x.target.isConnected ? fitCard(x.target) : sizes.unobserve(x.target))));
export function watchCard(el) { if (el) { fitCard(el); sizes.observe(el); } }
export const jaSize = (t) => (t.length > 24 ? "long" : t.length > 11 ? "mid" : "");
const KIND = { words: "单词", examples: "例句", text: "课文句子" };

// 背卡片的按键，和合格線同一套：空格翻面，再按一次就是认识；D 不认识；R 再听；Z 撤销
// c = { shown 翻过来没有, end 到头了没有, flip(), rate(对不对), say(), undo() }
export function cardKeys(e, c) {
  const k = e.code === "Space" ? " " : e.key.toLowerCase(), yes = k === " " || k === "enter";
  if (!yes && !["d", "1", "2", "r", "z"].includes(k)) return false;
  e.preventDefault();
  if (e.repeat) return true; // 按住不放，不能翻完面又接着判
  if (k === "z") c.undo();
  else if (c.end) return true;
  else if (k === "r") c.say();
  else if (c.shown) c.rate(yes || k === "2");
  else if (yes || k === "d") c.flip();
  return true;
}
export const undoButton = (act, n) => (n ? `<button class="form undo" data-act="${act}" aria-label="撤销上一个">${I.undo}<span class="nophone">撤销</span><kbd>Z</kbd></button>` : "");

// box：画在哪里；list：题目；opts：{ done(): 结果页上的按钮, onChange(), autoplay }
export function cardSession(box, list, opts = {}) {
  stopCards();
  cur = { box, list, opts, i: 0, shown: false, right: 0, wrong: [], hist: [], t0: Date.now(), saved: opts.saved };
  if (opts.saved) Object.assign(cur, opts.saved);
  cur.off = onKey((e) => {
    if (!cur?.box.isConnected) return false;
    if (e.key === "Escape" && cur.opts.exit) { cur.opts.exit(); return true; }
    // 没翻面时 R 只放中文，不露答案
    return cardKeys(e, { shown: cur.shown, end: cur.i >= cur.list.length, flip: reveal, rate, undo: undoCard, say: () => hearCard(cur.shown ? "j" : "z") });
  }, opts.level || 1);
  draw(!!opts.autoplay);
  return cur;
}
export function stopCards() { cur?.off?.(); cur = null; }
function draw(autoplay) {
  const s = cur;
  if (!s?.box.isConnected) return;
  s.opts.onProgress?.(s.i, s.list.length);
  if (s.i >= s.list.length) return result();
  const d = s.list[s.i];
  s.t0 = Date.now();
  s.box.innerHTML = `<div class="quiz">
    <div class="flip say-card ${s.shown ? "back" : ""}" ${s.shown ? "" : 'data-act="reveal"'}><div class="ftop"><progress max="${s.list.length}" value="${s.i + 1}" aria-label="进度"></progress><span class="side">${s.i + 1} / ${s.list.length} · ${KIND[d.cat] || (d.type === "word" ? "单词" : "句子")}${d.review ? `<span class="tag">待核对</span>` : ""}</span>
      <span class="fsay">${undoButton("undo", s.hist.length)}${data.hasTimes(d, "z") ? `<button class="form" data-act="hear-zh" aria-label="听中文">${I.sound}中文${s.shown ? "" : "<kbd>R</kbd>"}</button>` : ""}${s.shown && data.hasTimes(d, "j") ? `<button class="form" data-act="hear-ja" aria-label="听${data.voiceName(d)}">${I.sound}${data.voiceName(d)}<kbd>R</kbd></button>` : ""}</span></div><div class="face">
      <p class="fzh ${String(d.zh || "").length > 30 ? "long" : ""}">${mixHTML(d.zh || "（没有中文，听录音想意思）")}</p>
      ${s.shown ? `<div class="ans"><p class="fja ja ${jaSize(data.textOf(d.ja))}" lang="ja">${richHTML(d.ja)}</p>${data.hasTimes(d, "j") ? "" : `<p class="fhint">这一条没有原声</p>`}</div>` : `<p class="fhint">先自己用日语说出来</p>`}
    </div></div>
    <div class="fcbtns">${s.shown ? `<button class="btn soft xl" data-act="rate" data-v="0">没说对<kbd>D</kbd></button><button class="btn primary xl" data-act="rate" data-v="1">说对了<kbd>空格</kbd></button>` : `<button class="btn primary xl two" data-act="reveal">${I.eye}看答案<kbd>空格</kbd></button>`}</div></div>`;
  watchCard(s.box.querySelector(".flip"));
  if (data.hasTimes(d, "j")) pl.prepareClip(data.readFile(d), d.js, d.je).catch(() => {});
  if (!s.shown && data.hasTimes(d, "z")) {
    if (autoplay && isOn("zhsay") && !(pl.P.mode !== "clip" && pl.playing())) data.playSide(d, "z");
    else pl.prepareClip(data.readFile(d), d.zs, d.ze).catch(() => {});
  }
}
export function reveal() {
  if (!cur || cur.shown) return;
  cur.shown = true; draw(false);
  cur.box.querySelector(".flip")?.classList.add("turn");
  if (isOn("flipsay")) data.playSide(cur.list[cur.i], "j");
}
export function rate(right) {
  const s = cur, d = s?.list[s.i];
  if (!d) return;
  const before = store.S.cards[d.id], next = settle(before, right);
  s.hist.push({ id: d.id, before, changed: !!next, right });
  if (next) store.update((S) => { S.cards[d.id] = next; });
  pl.addStudy(Math.min(60, (Date.now() - s.t0) / 1000), 1);
  if (right) s.right++; else s.wrong.push(d);
  s.i++; s.shown = false;
  s.opts.onChange?.(s);
  draw(true);
  if (s.i >= s.list.length) store.syncNow();
}
export function undoCard() {
  const s = cur, h = s?.hist.pop();
  if (!h) return;
  if (h.changed) data.unmark(h.id, h.before);
  if (h.right) s.right--; else s.wrong.pop();
  s.i--; s.shown = false;
  s.opts.onChange?.(s);
  draw(true);
}
export const hearCard = (side) => cur && data.playSide(cur.list[cur.i], side);
export function redoWrong() {
  const s = cur;
  if (!s?.wrong.length) return;
  cardSession(s.box, s.wrong, { ...s.opts, saved: null, autoplay: true });
}
export function restartCards() { if (cur) cardSession(cur.box, cur.list, { ...cur.opts, saved: null }); }
function result() {
  const s = cur, n = s.right + s.wrong.length;
  s.box.innerHTML = `<div class="endcard"><p class="eyebrow">这一轮做完了</p><p class="bignum"><b>${s.right}</b><span>/ ${n} 个说对了</span></p>
    ${s.wrong.length ? `<ul class="wrongs">${s.wrong.slice(0, 40).map((d) => `<li><span class="ja" lang="ja">${richHTML(d.ja)}</span><span class="muted">${mixHTML(d.zh || "")}</span>${data.hasTimes(d, "j") ? `<button class="say" data-act="hear" data-id="${esc(d.id)}" aria-label="听原声">${I.sound}</button>` : ""}</li>`).join("")}</ul>` : `<p class="muted">全对了。</p>`}
    <div class="row">${s.wrong.length ? `<button class="btn primary" data-act="redo">没说对的再来一遍</button>` : ""}${s.opts.done?.(s) || ""}${undoButton("undo", s.hist.length)}</div></div>`;
}
