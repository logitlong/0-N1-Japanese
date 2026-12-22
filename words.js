// 单词：列表（卡片墙）和单词卡（翻转）
import * as store from "./store.js";
import * as pl from "./player.js";
import { richHTML, pitchOf, mixHTML, readings } from "./rich.js";
import { plain } from "./content.js";
import * as data from "./data.js";
import { hide, wordCardHTML, blockHTML, formsHTML, check } from "./render.js";
import { $, I, esc, ls, ACTS, seg, onKey, swipe, prefs, isOn, mix, toast } from "./ui.js";
import { watchCard, jaSize, cardKeys, undoButton } from "./cards.js";
import { foot, refreshSteps, hydrate } from "./unit.js";
import { openLyrics } from "./lyrics.js";
import { moreHTML } from "./net.js";

let W = null; // { p, box, i, flip, list, only, off }
const view = () => sessionStorage.getItem("n1jp.wview") || "list";

export function wordsStep(p, box) {
  const only = sessionStorage.getItem("n1jp.wonly") === "1";
  W?.off?.();
  W = { p, box, only, i: 0, flip: false, list: [], hist: [] };
  build();
  // 接着上次停下的地方：先找第一个没翻过的，都翻过了就找第一个还不认识的
  const r = (b) => store.S.cards[p.idOf(b)]?.r, k = W.list.findIndex((b) => r(b) === undefined);
  W.i = Math.max(0, k >= 0 ? k : W.list.findIndex((b) => r(b) !== 1));
  W.off = onKey(keys, 1);
  draw();
}
function build() {
  // 同一个词在讲义里出现两次的，只背一次
  const once = [...new Map(W.p.words.map((b) => [W.p.idOf(b), b]).reverse()).values()].reverse();
  W.list = mix(W.only ? once.filter((b) => store.S.cards[W.p.idOf(b)]?.r !== 1) : once);
}
function draw() {
  const { p, box } = W, v = view();
  if (!box.isConnected) return;
  const can = p.words.some((b) => data.hasTimes(p.find(b), "j"));
  const knownN = p.info.wordIds.filter((id) => store.S.cards[id]?.r === 1).length;
  box.innerHTML = `<section class="panel fill wordstep"><div class="bar">${seg("wview", [["list", "列表"], ["card", "单词卡"]], v, "单词看法")}
      <span class="muted wcount">${v === "list" ? `${p.info.wordIds.length} 个 · ` : ""}认识 <b data-known>${knownN}</b>${v === "list" ? "" : ` / ${p.info.wordIds.length}`}</span><span class="grow"></span>
      ${v === "list" ? `<div class="toggles"><button class="chip" data-act="show" data-v="kana" aria-pressed="${prefs.kana}">假名</button><button class="chip" data-act="show" data-v="zh" aria-pressed="${prefs.zh}">中文</button></div>` : `<div class="faces"><span class="muted">正面</span>${seg("face", [["kanji", "汉字"], ["kana", "假名"], ["zh", "中文"]], prefs.face, "单词卡正面")}</div><button class="chip" data-act="wonly" aria-pressed="${W.only}"><span><i class="nophone">只看</i>不认识的</span></button>`}
      ${can ? `<button class="btn quiet" data-act="listen-words">${I.ear}连着听</button>` : ""}</div>
    ${v === "list" ? `<div class="scroll"><div class="wgrid ${hide()}">${(p.unit.level.id === "fy" ? p.words : p.content.words).map((b) => (b.t === "word" ? wordCardHTML(p, b, moreHTML(p.unit.id, p.idOf(b), plain(b.rich))) : blockHTML(p, b))).join("")}</div>
        <div class="stepfoot">${foot(p, "words", `<button class="btn primary" data-act="wview" data-v="card">用单词卡背</button>`)}</div></div>`
      : `<div class="flipwrap" id="flip"></div>`}</section>`;
  if (v === "card") drawCard(); else hydrate(box);
}
function drawCard() {
  const box = $("#flip"), { p, list } = W;
  if (!box) return;
  if (W.i >= list.length) {
    const k = p.info.wordIds.filter((id) => store.S.cards[id]?.r === 1).length, rest = p.info.wordIds.length - k;
    box.innerHTML = `<div class="endcard"><p class="bignum"><b>${k}</b><span>/ ${p.info.wordIds.length} 个认识</span></p>
      <p class="muted">${rest ? `还有 ${rest} 个不认识或没看过。` : "这一组的单词都认识了。"}</p>
      <div class="row">${rest ? `<button class="btn primary" data-act="wagain" data-v="rest">再过一遍不认识的</button>` : ""}<button class="btn soft" data-act="wagain" data-v="all">从头再来</button></div>
      <div class="row">${foot(p, "words")}</div></div>`;
    return;
  }
  const b = list[W.i], d = p.find(b), face = prefs.face, id = p.idOf(b), r = store.S.cards[id]?.r;
  const kana = readings(b.kana).join("、") || plain(b.rich);
  const zh = plain(b.zh).replace(/[（(][^）)]*[ぁ-んァ-ヶ][^）)]*[）)]/g, "").trim() || plain(b.zh); // 正面不露出日语
  const front = face === "zh" ? `<p class="fzh ${zh.length > 30 ? "long" : ""}">${b.pos ? `<span class="pos">${mixHTML(b.pos)}</span>` : ""}${mixHTML(zh)}</p><p class="fhint">先说出日语，再翻面</p>`
    : face === "kana" ? `<p class="fja ja ${jaSize(kana)}" lang="ja">${esc(kana)}</p><p class="fhint">汉字怎么写？什么意思？</p>`
    : `<p class="fja ja ${jaSize(plain(b.rich))}" lang="ja">${esc(plain(b.rich))}</p><p class="fhint">怎么读？什么意思？</p>`;
  // 下面有假名和声调线，大字上就不再重复标假名
  const back = `<p class="fja ja ${jaSize(plain(b.rich))}" lang="ja">${b.kana ? esc(plain(b.rich)) : richHTML(b.rich)}</p>${b.kana ? `<div class="fpitch">${pitchOf(b)}</div>` : ""}
    <p class="fzh ${plain(b.zh).length > 30 ? "long" : ""}">${b.pos ? `<span class="pos">${mixHTML(b.pos)}</span>` : ""}${mixHTML(b.zh)}${check(b)}</p>${formsHTML(d)}${b.mem?.length ? `<p class="mem">记法：<span>${mixHTML(b.mem)}</span></p>` : ""}${moreHTML(p.unit.id, id, plain(b.rich))}`;
  const say = W.flip && data.hasTimes(d, "j") ? `<button class="form" data-act="hear" data-id="${esc(d.id)}" data-clip="${esc(pl.clipKey(data.readFile(d), d.js, d.je))}" aria-label="听${data.voiceName(d)}">${I.sound}${data.voiceName(d)}<kbd>R</kbd></button>` : "";
  box.innerHTML = `<div class="flip ${W.flip ? "back" : ""}" data-act="wflip" tabindex="0" role="button" aria-label="${W.flip ? "背面，点一下翻回正面" : "正面，点一下翻面"}"><div class="ftop"><progress max="${list.length}" value="${W.i + 1}" aria-label="进度"></progress><span class="side">${W.i + 1} / ${list.length}${r === 1 ? " · 认识" : r === 0 ? " · 不认识" : ""}</span><span class="fsay">${undoButton("wundo", W.hist.length)}${say}</span></div><div class="face">${W.flip ? back : front}</div></div>
    <div class="fcbtns"><button class="btn round" data-act="wnav" data-v="-1" aria-label="上一张" ${W.i ? "" : "disabled"}>${I.left}</button>
      ${W.flip ? `<button class="btn soft xl" data-act="wrate" data-v="0">不认识<kbd>D</kbd></button><button class="btn primary xl" data-act="wrate" data-v="1">认识<kbd>空格</kbd></button>`
        : `<button class="btn primary xl two" data-act="wflip">${I.eye}翻过来<kbd>空格</kbd></button>`}
      <button class="btn round" data-act="wnav" data-v="1" aria-label="下一张">${I.right}</button></div>`;
  watchCard($(".flip", box));
  swipe($(".flip", box), { left: () => go(1), right: () => go(-1) });
}
function go(d) { W.i = Math.max(0, Math.min(W.list.length, W.i + d)); W.flip = false; drawCard(); }
function flip() {
  W.flip = !W.flip; drawCard();
  const el = $(".flip"); el?.classList.add("turn");
  if (W.flip) { const d = W.p.find(W.list[W.i]); if (d && isOn("flipsay") && !(pl.P.mode !== "clip" && pl.playing())) data.playSide(d); }
}
function rate(right) {
  const id = W.p.idOf(W.list[W.i]), before = store.S.cards[id];
  data.mark(id, right, true);
  W.hist.push({ i: W.i, id, before, changed: store.S.cards[id] !== before });
  counted();
  go(1);
}
function undo() {
  const h = W.hist.pop();
  if (!h) return;
  if (h.changed) data.unmark(h.id, h.before);
  counted();
  W.i = h.i; W.flip = false; drawCard();
}
function counted() {
  refreshSteps();
  const n = $("[data-known]");
  if (n) n.textContent = W.p.info.wordIds.filter((id) => store.S.cards[id]?.r === 1).length;
}
function keys(e) {
  if (!W?.box.isConnected || view() !== "card" || !$("#flip")) return false;
  if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); return true; }
  if (e.key === "ArrowRight") { e.preventDefault(); go(1); return true; }
  const d = W.list[W.i] && W.p.find(W.list[W.i]);
  return cardKeys(e, { shown: W.flip, end: W.i >= W.list.length, flip, rate, undo, say: () => (d && data.hasTimes(d, "j") ? data.playSide(d) : toast("这个词没有录音")) });
}
ACTS.wview = (b) => { sessionStorage.setItem("n1jp.wview", b.dataset.v); W.hist = []; build(); W.i = Math.min(W.i, W.list.length); draw(); };
ACTS.face = (b) => { ls.set("n1jp.face", b.dataset.v); W.flip = false; draw(); };
ACTS.wflip = () => flip();
ACTS.wnav = (b) => go(Number(b.dataset.v));
ACTS.wundo = () => undo();
ACTS.wrate = (b) => rate(b.dataset.v === "1");
ACTS.wonly = (b) => { W.only = !W.only; b.setAttribute("aria-pressed", String(W.only)); sessionStorage.setItem("n1jp.wonly", W.only ? "1" : "0"); build(); W.hist = []; W.i = 0; W.flip = false; drawCard(); };
ACTS.wagain = (b) => { W.only = b.dataset.v === "rest"; sessionStorage.setItem("n1jp.wonly", W.only ? "1" : "0"); build(); W.hist = []; W.i = 0; W.flip = false; draw(); };
ACTS["listen-words"] = () => openLyrics({ what: "words", scope: "unit", unit: W.p.unit, start: true });
