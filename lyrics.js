// 底部播放条 + 歌词页
import * as store from "./store.js";
import * as pl from "./player.js";
import { richHTML, mixHTML, readings } from "./rich.js";
import { slotAt, WHATS, LOOP_NAMES } from "./lyric.js";
import * as data from "./data.js";
import { teachingHTML, hide } from "./render.js";
import { $, $$, I, esc, ls, clock, toast, ACTS, onKey, swipe, prefs, phone, reduced, opt } from "./ui.js";

const RATES = [1, 1.25, 1.5, 0.75, 0.9];
const SCOPES = { unit: "这一篇", started: "学过的", level: "整级" };
// open: 0 收起 | 1 展开 | 2 铺满
const V = { open: 0, sheet: false, view: ls.get("n1jp.lview") === "one" ? "one" : "lyric", touched: 0, sig: "", line: -2, want: null, wait: false, empty: "", drag: false };

const bar = document.getElementById("bar");
const page = document.getElementById("lyr");

const hasContext = () => !pl.P.closed && (pl.P.lyric || pl.P.track || pl.P.mode === "walk" || pl.P.mode === "clip");
const lyricNow = () => pl.P.lyric?.queue[pl.P.lyric.ti];
const isLyric = () => !!pl.P.lyric && (pl.P.mode === "lyric" || pl.P.mode === "idle" || pl.P.mode === "clip");

function now() {
  const P = pl.P;
  if (P.mode === "walk" && P.walk) { const d = P.walk.items[P.walk.i]; return { title: d.follow ? "跟读" : "走路练", sub: `${P.walk.i + 1} / ${P.walk.items.length}`, line: P.walk.ja || d.follow ? data.textOf(d.ja) : d.zh }; }
  if (isLyric()) {
    const x = lyricNow(), l = x.blind?.() ? null : x.lines[x.slots[P.lyric.si]?.i];
    if (x.what === "use") return { title: x.title, lang: "ja", sub: `AI 编的对话 · ${x.useId.startsWith("daily/") ? x.useId.slice(11).replace("-", " 月 ") + " 日" : "这一篇"}`, line: l ? data.textOf(l.d.ja) : "", zh: l?.d.zh };
    return { title: x.title, lang: data.titleLang({ id: x.unitId }), sub: `${WHATS[x.what]} · ${P.lyric.ti + 1} / ${P.lyric.queue.length}`, line: l ? data.textOf(l.d.ja) : "", zh: l?.d.zh };
  }
  const t = P.track && pl.info(P.track.lesson);
  if (t) return { title: data.titleText(t.unit), lang: data.titleLang(t.unit), sub: `${data.placeName(t.unit)} · ${pl.trackLabel(t.lesson, P.track.k)}`, line: "" };
  return { title: /-(say|kana)\.m4a/.test(P.clipKey || "") ? "电脑读音" : "原声", sub: "", line: "" };
}

// ---------- 底部播放条 ----------
function drawBar() {
  const show = hasContext();
  bar.hidden = !show;
  document.body.classList.toggle("hasbar", !!show);
  if (!show) return;
  if (!bar.firstChild) {
    bar.innerHTML = `<div class="bprog"><i></i></div><div class="brow">
      <button class="cb" data-act="prev" aria-label="上一条">${I.prev}</button>
      <button class="cb main" data-act="toggle" id="bplay"></button>
      <button class="cb" data-act="next" aria-label="下一条">${I.next}</button>
      <button class="binfo" data-act="expand" aria-label="展开歌词页"><span class="btext"><b id="btitle"></b><small id="bsub"></small></span><span class="bline"><span class="ja" lang="ja" id="bline"></span><small id="bzh"></small></span></button>
      <button class="pill" data-act="rate-next" id="brate" aria-label="播放速度"></button>
      <button class="pill" data-act="loop" id="bloop" aria-label="循环方式"></button>
      <button class="cb" data-act="expand" aria-label="展开">${I.up}</button>
      <button class="cb" data-act="bar-close" aria-label="关掉播放器">${I.x}</button></div>`;
  }
  const n = now(), P = pl.P, on = pl.mainPlaying();
  $("#btitle").textContent = n.title;
  $("#btitle").lang = n.lang || "zh-CN";
  $("#bsub").textContent = P.error || (P.loading ? "正在读取…" : n.sub);
  $("#bsub").classList.toggle("warn", !!P.error);
  $("#bline").textContent = n.line || "";
  $("#bzh").textContent = n.zh || "";
  setPlay($("#bplay"), on);
  $("#brate").textContent = P.rate === 1 ? "原速" : `${P.rate}×`;
  $("#brate").classList.toggle("on", P.rate !== 1);
  $("#bloop").textContent = LOOP_NAMES[P.loop];
  $("#bloop").classList.toggle("on", P.loop !== "off");
  $("#bloop").hidden = !isLyric();
}
function setPlay(btn, on) {
  if (!btn || btn.dataset.i === String(on)) return;
  btn.dataset.i = on; btn.innerHTML = on ? I.pause : I.play; btn.setAttribute("aria-label", on ? "暂停" : "播放");
}

// ---------- 歌词页 ----------
export async function openLyrics({ what, scope, unit, start }) {
  const pick = { what, scope, unit: unit?.id };
  V.want = pick; V.empty = ""; V.wait = true; // 句子还没读好时页面也要先打开，不能当成没东西放
  setOpen(phone() ? 2 : Math.max(V.open, 2));
  const queue = await data.lyricQueue(what, scope, unit);
  if (V.want !== pick) return;
  V.wait = false;
  if (!queue.length) {
    V.empty = scope === "started" && !data.startedLessons().length ? "学过的课里还没有可以放的。" : "这段录音还没有按句分好时间。";
    V.sig = ""; return draw();
  }
  saveWant(pick);
  pl.playLyric(queue, { meta: pick, play: !!start });
  V.sig = ""; V.touched = 0; draw();
}
const saveWant = (m) => ls.set("n1jp.lyric", JSON.stringify(m));
// 刷新页面后：上次在听歌词的话，把播放条放回原处（不自动出声）
export async function restoreLyrics() {
  let m = null;
  try { m = JSON.parse(ls.get("n1jp.lyric")); } catch {}
  if (!m?.line || pl.P.lyric || (pl.P.track && (pl.lastPosition()?.at || 0) > m.at)) return;
  const unit = pl.unit(m.unit);
  const queue = await data.lyricQueue(m.what, m.scope, unit);
  for (let ti = 0; ti < queue.length; ti++) {
    const i = queue[ti].lines.findIndex((l) => l.d.id === m.line);
    if (i >= 0) { pl.playLyric(queue, { meta: m, ti, si: queue[ti].slots.findIndex((s) => s.i === i), play: false }); return; }
  }
}
function remember() {
  const x = lyricNow(), l = x?.lines[x.slots[pl.P.lyric.si]?.i];
  if (l && pl.P.mode === "lyric") saveWant({ ...pl.P.lyric.meta, line: l.d.id, at: Date.now() });
}

export function setOpen(v) {
  const was = V.open;
  V.open = v; V.sheet = false;
  if (!v) {
    page.classList.remove("in");
    setTimeout(() => { if (!V.open) { page.hidden = true; page.innerHTML = ""; V.sig = ""; V.want = null; V.wait = false; V.empty = ""; } }, reduced() ? 0 : 240);
    document.body.classList.remove("lyr-on");
    if (was) { const m = $("#main") || $("main"); m.tabIndex = -1; m.focus({ preventScroll: true }); } // 焦点还给页面，接着按空格翻卡片
    return;
  }
  page.hidden = false;
  page.classList.toggle("max", v === 2);
  document.body.classList.toggle("lyr-on", v === 2);
  V.sig = ""; V.touched = 0;
  draw();
  if (!was) { void page.offsetHeight; page.classList.add("in"); ($("#lplay") || $(".lyr-close", page))?.focus({ preventScroll: true }); } // 空格就是暂停 / 播放
}
export const lyricsOpen = () => V.open;

const lineHTML = (l, i, type) => `<div class="ln ${type}" data-act="line" data-v="${i}" role="button" tabindex="0">${l.d.who ? `<small class="lwho" lang="ja">${esc(l.d.who)}</small>` : ""}<p class="ja" lang="ja">${richHTML(l.d.ja)}</p>${l.d.zh ? `<p class="zh">${mixHTML(l.d.zh)}</p>` : ""}${l.d.review ? `<span class="tag">待核对</span>` : ""}${l.reps > 1 ? `<span class="dots" aria-hidden="true">${"<i></i>".repeat(Math.min(3, l.reps))}</span>` : ""}</div>`;

function signature() {
  const P = pl.P;
  if (V.empty) return `empty:${V.empty}`;
  if (V.wait) return "wait";
  if (P.mode === "walk") return `walk:${P.walk?.i}:${P.walk?.ja}`;
  if (isLyric()) return `ly:${P.lyric.ti}:${lyricNow().path}:${lyricNow().what}:${!!lyricNow().blind?.()}:${V.view}:${P.lyric.queue.length}`;
  return P.track ? `tr:${P.track.lesson}` : "none";
}
function frame() {
  page.innerHTML = `<div class="lyr-head"><span class="grab" aria-hidden="true"></span>
      <button class="cb lyr-close" data-act="fold" aria-label="收起（Esc）">${I.chevDown}</button>
      <div class="lyr-title"><b id="ltitle"></b><small id="lsub"></small></div>
      <button class="cb lyr-max" data-act="max" id="lmax"></button></div>
    <div class="lyr-tools" id="ltools"></div>
    <div class="lyr-body" id="lbody"></div>
    <div class="lyr-ctl"><div class="seek"><span id="lcur">0:00</span><input type="range" id="lseek" min="0" max="1" step="0.5" value="0" aria-label="播放位置"><span id="ldur">0:00</span></div>
      <div class="ctlrow"><button class="pill" data-act="rate-next" id="lrate" aria-label="播放速度"></button>
        <button class="cb" data-act="prev" id="lprev">${I.prev}</button>
        <button class="cb main" data-act="toggle" id="lplay"></button>
        <button class="cb" data-act="next" id="lnext">${I.next}</button>
        <button class="pill" data-act="loop" id="lloop" aria-label="循环方式"></button>
        <button class="pill" data-act="sheet" id="lmore" aria-label="更多">${I.sliders}</button></div></div>
    <div class="lyr-sheet" id="lsheet" hidden></div>`;
  const seek = $("#lseek", page);
  seek.addEventListener("input", () => { V.drag = true; $("#lcur").textContent = clock(seek.value); });
  seek.addEventListener("change", () => { V.drag = false; pl.seekTo(Number(seek.value)); });
  swipe($(".lyr-head", page), { down: () => setOpen(0) });
  const body = $("#lbody", page);
  const hold = () => { V.touched = Date.now(); };
  body.addEventListener("wheel", hold, { passive: true });
  body.addEventListener("touchmove", hold, { passive: true });
  body.addEventListener("pointerdown", (e) => { if (!e.target.closest(".ln, button")) hold(); });
  let y0 = 0, top = false;
  body.addEventListener("touchstart", (e) => { y0 = e.touches[0].clientY; const sc = e.target.closest(".scroll"); top = !sc || sc.scrollTop <= 0; }, { passive: true });
  body.addEventListener("touchend", (e) => { if (top && e.changedTouches[0].clientY - y0 > 110) setOpen(0); }, { passive: true });
}
function tools() {
  const P = pl.P, lyric = isLyric() && !V.empty;
  const chip = (act, v, name, on) => `<button class="chip" data-act="${act}" data-v="${v}" aria-pressed="${on}">${name}</button>`;
  const what = V.want?.what || P.lyric?.meta?.what, scope = V.want?.scope || P.lyric?.meta?.scope;
  if (P.mode === "walk") return "";
  if (!lyric && !V.empty) return `${chip("show-lyr", "kana", "假名", prefs.kana)}${chip("show-lyr", "zh", "中文", prefs.zh)}`;
  return `<button class="chip pick" data-act="sheet">${what === "use" ? "AI 编的对话" : `${esc(WHATS[what] || "课文")} · ${esc(SCOPES[scope] || "这一篇")}`}${I.chevDown}</button>
    <span class="seg small" role="group" aria-label="看法"><button data-act="lview" data-v="lyric" aria-pressed="${V.view === "lyric"}">歌词滚动</button><button data-act="lview" data-v="one" aria-pressed="${V.view === "one"}">只看当前句</button></span>
    ${chip("show-lyr", "kana", "假名", prefs.kana)}${chip("show-lyr", "zh", "中文", prefs.zh)}
    ${what === "use" ? "" : `<button class="chip" data-act="once" aria-pressed="${P.once}">每句只听一遍</button>`}`;
}
function sheet() {
  const box = $("#lsheet");
  if (!box) return;
  box.hidden = !V.sheet;
  if (!V.sheet) return;
  const P = pl.P, m = V.want || P.lyric?.meta || { what: "text", scope: "unit" };
  const row = (title, act, items, on) => `<div class="srow"><b>${title}</b><div>${items.map(([k, n]) => `<button class="chip" data-act="${act}" data-v="${k}" aria-pressed="${String(k) === String(on)}">${n}</button>`).join("")}</div></div>`;
  box.innerHTML = `<div class="sback" data-act="sheet"></div><div class="scard" role="dialog" aria-label="放什么">
    ${row("放什么", "what", Object.entries(WHATS), isLyric() || V.empty ? m.what : "")}
    ${row("范围", "lscope", Object.entries(SCOPES), isLyric() || V.empty ? m.scope : "")}
    ${row("定时停止", "sleep", [[0, "不定时"], [10, "10 分钟"], [20, "20 分钟"], [30, "30 分钟"], [60, "60 分钟"], ["end", "放完这条停"]], P.sleep)}
    <button class="btn soft" data-act="sheet">好了</button></div>`;
}
function body() {
  const box = $("#lbody"), P = pl.P;
  page.classList.toggle("is-empty", !!V.empty);
  if (V.empty) { box.innerHTML = `<div class="lyr-empty"><p>${esc(V.empty)}</p><p class="muted">可以换一种内容或范围。</p><button class="btn soft" data-act="sheet">换一个</button></div>`; return; }
  if (V.wait) { box.innerHTML = `<div class="lyr-empty"><p class="muted">正在读取…</p></div>`; return; }
  if (P.mode === "walk") {
    const d = P.walk.items[P.walk.i];
    box.innerHTML = `<div class="lyr-one"><div class="ln cur"><p class="zh">${mixHTML(d.zh)}</p>${P.walk.ja || d.follow ? `<p class="ja" lang="ja">${richHTML(d.ja)}</p>` : `<p class="ja">轮到你说了</p>`}</div></div>`; return;
  }
  if (isLyric()) {
    const x = lyricNow(), type = x.what === "words" ? "w" : "t";
    if (x.blind?.()) { box.innerHTML = `<div class="lyr-empty"><p>先只用耳朵听</p><p class="muted">答完两道题，文字就会出来。</p></div>`; V.line = -2; return; }
    box.innerHTML = V.view === "one" ? `<div class="lyr-one ${hide()}"></div>`
      : `<div class="lyr-list scroll ${hide()}"><div class="pad"></div>${x.lines.map((l, i) => lineHTML(l, i, type)).join("")}<div class="pad"></div></div>`;
    V.line = -2;
    return;
  }
  // 讲解没有逐句文字：放这一段在讲的单词或语法
  const x = P.track && pl.info(P.track.lesson);
  if (!x) { box.innerHTML = `<div class="lyr-empty"><p>现在没有在放的内容。</p></div>`; return; }
  box.innerHTML = `<div class="scroll lyr-teach"><p class="muted">老师在讲${esc(x.lesson.kind || "这一课")}。讲解没有逐句文字，下面是这一段讲的内容。</p><div class="loading">正在读…</div></div>`;
  data.loadUnit(x.unit).then((p) => {
    const el = $(".lyr-teach", box);
    if (!el || pl.P.track?.lesson !== x.lesson.id) return;
    el.lastElementChild.outerHTML = teachingHTML(p, x.lesson);
  });
}
function sync(force) {
  if (!V.open || !page.firstChild) return;
  const P = pl.P;
  if (!isLyric() || V.empty || V.wait) return;
  const x = lyricNow(), slot = x.slots[P.lyric.si], k = slot?.i ?? -1;
  if (V.view === "one") {
    const one = $(".lyr-one", page);
    if (!one) return;
    if (k !== V.line || force) {
      const l = x.lines[k], d = l?.d;
      one.innerHTML = l ? `${lineHTML(l, k, x.what === "words" ? "w" : "t")}${x.what === "words" && d.kana ? `<p class="onekana" lang="ja">${esc(readings(d.kana).join("、"))}</p>` : ""}<p class="onen">${k + 1} / ${x.lines.length}</p>` : "";
      one.firstElementChild?.classList.add("cur");
      one.classList.toggle("long", !!l && data.textOf(d.ja).length > 30);
    }
  } else {
    const list = $(".lyr-list", page);
    if (!list) return;
    if (k !== V.line || force) {
      list.querySelectorAll(".ln").forEach((el) => { const i = Number(el.dataset.v); el.classList.toggle("cur", i === k); el.classList.toggle("near", Math.abs(i - k) === 1); el.toggleAttribute("aria-current", i === k); });
    }
    // 手动翻过以后 4 秒内不拉回
    const el = list.querySelector(".ln.cur");
    const free = Date.now() - V.touched > 4000;
    if (el && free && (k !== V.line || force || V.held)) list.scrollTo({ top: el.offsetTop - list.clientHeight * 0.44 + el.offsetHeight / 2, behavior: force || reduced() ? "auto" : "smooth" });
    V.held = !free;
  }
  V.line = k;
  page.querySelectorAll(".ln.cur .dots i").forEach((d, i) => d.classList.toggle("on", i <= (slot?.rep ?? 0)));
}
export function draw() {
  drawBar();
  if (!V.open) return;
  if (!page.firstChild) frame();
  const P = pl.P, blank = V.empty || V.wait, n = hasContext() || isLyric() ? now() : null;
  if (!blank && !n) return setOpen(0);
  $("#ltitle").textContent = blank ? "磨耳朵" : n.title;
  $("#ltitle").lang = (!blank && n.lang) || "zh-CN";
  $("#lsub").textContent = blank ? "" : P.error || (P.loading ? "正在读取…" : n.sub);
  $("#lmax").innerHTML = V.open === 2 ? I.exitFull : I.full;
  $("#lmax").setAttribute("aria-label", V.open === 2 ? "缩回去" : "铺满整个屏幕");
  const t = tools(); if ($("#ltools").dataset.h !== t) { $("#ltools").innerHTML = t; $("#ltools").dataset.h = t; }
  const ly = isLyric() && !blank;
  page.classList.toggle("is-lyric", ly);
  setPlay($("#lplay"), pl.mainPlaying());
  $("#lrate").textContent = P.rate === 1 ? "原速" : `${P.rate}×`;
  $("#lrate").classList.toggle("on", P.rate !== 1);
  $("#lloop").innerHTML = `${I.repeat}<span>${LOOP_NAMES[P.loop]}</span>`;
  $("#lloop").classList.toggle("on", P.loop !== "off");
  $("#lloop").hidden = !ly;
  $("#lprev").setAttribute("aria-label", ly ? "上一句" : "上一段");
  $("#lnext").setAttribute("aria-label", ly ? "下一句" : "下一段");
  const sig = signature();
  if (sig !== V.sig) { V.sig = sig; body(); sync(true); } else sync();
  if (V.sheet) sheet(); else $("#lsheet").hidden = true;
  time();
}
export function time() {
  const t = pl.time(), d = pl.duration();
  const i = $("#bar .bprog i");
  if (i) i.style.setProperty("width", `${d && pl.P.mode !== "walk" ? Math.min(100, (t / d) * 100) : 0}%`);
  if (!V.open || V.drag || !$("#lseek")) return;
  const seek = $("#lseek");
  seek.max = Math.max(1, Math.round(d)); seek.value = t;
  seek.style.setProperty("--p", `${d ? (t / d) * 100 : 0}%`);
  $("#lcur").textContent = clock(t); $("#ldur").textContent = clock(d);
  sync();
}
export function onPlayer(type) {
  if (type === "time") return time();
  if (type === "line") remember();
  draw();
  time();
}

ACTS.expand = () => { if (phone()) return setOpen(2); setOpen(V.open ? 2 : 1); };
ACTS.fold = () => setOpen(0);
ACTS.max = () => setOpen(V.open === 2 ? 1 : 2);
ACTS["bar-close"] = () => { setOpen(0); ls.set("n1jp.lyric", ""); pl.close(); };
ACTS.line = (b) => {
  V.touched = 0;
  const i = Number(b.dataset.v);
  if (V.view !== "one") { pl.lyricTap(i); sync(true); } else pl.toggle();
};
ACTS.lview = (b) => { V.view = b.dataset.v; ls.set("n1jp.lview", V.view); V.sig = ""; draw(); };
ACTS["show-lyr"] = (b) => {
  const k = b.dataset.v, on = !prefs[k];
  ls.set(`n1jp.${k}`, on ? "1" : "0");
  $$(".lyr-list, .lyr-one, .lyr-teach .wgrid, .lyr-teach .gpoint, .lyr-teach .reading, .reading, .wgrid, .gpoint").forEach((el) => el.classList.toggle(`no${k}`, !on));
  draw(); sync(true);
};
ACTS.once = () => { pl.setOnce(!pl.P.once); };
ACTS.sheet = () => { V.sheet = !V.sheet; sheet(); };
const change = (patch) => {
  const m = V.want || pl.P.lyric?.meta || { what: "text", scope: "unit", unit: data.currentUnit()?.id };
  const x = pl.P.track && pl.info(pl.P.track.lesson);
  const unit = pl.unit((isLyric() || V.empty ? m.unit : x?.unit.id) || m.unit) || data.currentUnit();
  openLyrics({ ...(m.what === "use" ? { what: "text", scope: "unit" } : { what: m.what, scope: m.scope }), ...patch, unit, start: true });
};
ACTS.what = (b) => change({ what: b.dataset.v });
ACTS.lscope = (b) => change({ scope: b.dataset.v });
ACTS.sleep = (b) => { pl.setSleep(b.dataset.v === "end" ? "end" : Number(b.dataset.v)); V.sheet = true; sheet(); toast(b.dataset.v === "0" ? "不定时停止" : b.dataset.v === "end" ? "放完这一条就停" : `${b.dataset.v} 分钟后停`); };
ACTS["rate-next"] = () => pl.setRate(RATES[(RATES.indexOf(pl.P.rate) + 1) % RATES.length] || 1);
ACTS.loop = () => pl.setLoop();

onKey((e) => {
  if (e.key === "Escape" && V.open) {
    if (V.sheet) { V.sheet = false; sheet(); } else if (V.open === 2 && !phone()) setOpen(1); else setOpen(0);
    return true;
  }
  if (!V.open) return false;
  if ((e.key === "Enter" || e.code === "Space") && e.target.closest(".ln")) { e.preventDefault(); ACTS.line(e.target.closest(".ln")); return true; }
  if (e.code === "Space" && !e.target.closest("button")) { e.preventDefault(); pl.toggle(); return true; }
  if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); isLyric() ? pl.lyricStep(-1) : pl.seekBy(-Number(opt("seek"))); return true; }
  if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); isLyric() ? pl.lyricStep(1) : pl.seekBy(Number(opt("seek"))); return true; }
  return e.key.length === 1; // 歌词页开着，字母数字不传给下面的单词卡
}, 5);
addEventListener("resize", () => sync(true));
