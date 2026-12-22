// 播放器：整个应用只用一个 <audio>。锁屏时靠 ended 事件接着放，停顿用静音音频，不用定时器。
import * as store from "./store.js";
import { stamp, latestPosAt } from "./merge.js";
import { dayKey } from "./srs.js";
import { toWav, silence, cut } from "./wav.js";
import { opt, isOn } from "./ui.js";
import { advance, slotAt, stepLine, firstSlotOf, nextSlot, nextLoop, LOOPS } from "./lyric.js";

const audio = document.getElementById("audio");
export const P = { mode: "idle", track: null, loading: false, error: "", rate: 1, sleep: 0, walk: null, clipKey: "", lyric: null, loop: "off", once: false, closed: false };
try {
  P.rate = Number(localStorage.getItem("n1jp.rate")) || 1;
  P.loop = LOOPS.includes(localStorage.getItem("n1jp.loop")) ? localStorage.getItem("n1jp.loop") : "off";
  P.once = localStorage.getItem("n1jp.once") === "1";
} catch {}

let listeners = [], onPaused = () => {};
export const subscribe = (fn) => listeners.push(fn);
export const whenPaused = (fn) => { onPaused = fn; };
const emit = (type = "state") => listeners.forEach((fn) => fn(type));

let gen = 0, ready = false, holding = false, wantPlay = false, pendingStart = 0, sleepAt = 0;
let saved = "", heardAcc = 0, lastTick = 0, lastSave = 0;

// ---------- 目录：课、篇 ----------
let order = [], byId = new Map(), units = new Map();
const bare = (t) => String(t ?? "").replace(/\s*[(（](单词|语法|课文)[)）]\s*$/, "");
export function setCatalog(cat) {
  order = []; byId = new Map(); units = new Map();
  for (const level of cat?.levels || []) {
    let no = 0;
    for (const lesson of level.lessons || []) {
      const id = lesson.kind && lesson.group ? lesson.group : lesson.id;
      let unit = units.get(id);
      if (!unit) units.set(id, (unit = { id, level, no: lesson.kind ? ++no : lesson.no, grouped: !!lesson.kind, title: lesson.kind ? bare(lesson.title) : lesson.title, lessons: [] }));
      unit.lessons.push(lesson);
      const x = { lesson, level, unit };
      order.push(x); byId.set(lesson.id, x);
    }
  }
}
export const info = (id) => byId.get(id);
export const unit = (id) => units.get(id);
export const unitsOf = (level) => [...units.values()].filter((u) => u.level.id === level);
export const lessons = () => order;
export const unitName = (u) => `${u.level.name} 第 ${u.no} ${u.grouped ? "篇" : "课"}`;
// 一课里按学习顺序：讲解 1、2、3……再到朗读版
export const tracksOf = (l) => [...(l.parts || []).map((p, i) => ({ ...p, k: `p${i + 1}` })), ...(l.read ? [{ ...l.read, k: "r" }] : [])];
export const trackFile = (t) => (t && byId.get(t.lesson) ? tracksOf(byId.get(t.lesson).lesson).find((x) => x.k === t.k) : null);
export function partLabel(lesson, k) {
  if (k === "r") return "朗读版";
  const n = lesson?.parts?.[Number(k.slice(1)) - 1]?.n ?? Number(k.slice(1)); // 原来的编号，可能缺号
  return (lesson?.parts?.length || 0) > 1 || n > 1 ? `讲解 ${n}` : "讲解";
}
export const trackLabel = (lesson, k) => `${lesson.kind ? `${lesson.kind} · ` : ""}${partLabel(lesson, k)}`;
// 上一段 / 下一段：同一级别里按学习顺序接着放
export function neighbor(t, dir) {
  const x = t && byId.get(t.lesson);
  if (!x) return null;
  const own = tracksOf(x.lesson), i = own.findIndex((a) => a.k === t.k);
  if (own[i + dir]) return { lesson: t.lesson, k: own[i + dir].k };
  for (let j = order.indexOf(x) + dir; order[j] && order[j].level === x.level; j += dir) {
    const list = tracksOf(order[j].lesson);
    if (list.length) return { lesson: order[j].lesson.id, k: (dir > 0 ? list[0] : list.at(-1)).k };
  }
  return null;
}

// ---------- 文件地址 ----------
const urls = new Map(); // 路径 → blob 地址
async function urlFor(path) {
  if (urls.has(path)) return urls.get(path);
  if (store.LOCAL && !store.downloaded.has(path)) return path;
  const url = URL.createObjectURL(await store.fileBlob(path));
  urls.set(path, url);
  for (const [p, u] of urls) { if (urls.size <= 4) break; if (audio.src !== u && p !== path) { URL.revokeObjectURL(u); urls.delete(p); } }
  return url;
}
const instant = (path) => urls.get(path) || (store.LOCAL && !store.downloaded.has(path) ? path : null);
const prefetch = (t) => { const f = trackFile(t); if (f) urlFor(f.f).catch(() => {}); };

let silentUrl = "";
function hold() { // 读取文件时先放静音，保住播放权限和锁屏控件
  silentUrl ||= URL.createObjectURL(new Blob([toWav([silence(1, 8000)], 8000)], { type: "audio/wav" }));
  holding = true; wantPlay = true; P.loading = true;
  audio.loop = true; audio.src = silentUrl; audio.play().catch(() => {});
}
function apply(url, start = 0, play = true) {
  holding = false; P.loading = false; P.error = "";
  pendingStart = start; ready = false;
  audio.loop = false; audio.src = url;
  audio.defaultPlaybackRate = audio.playbackRate = P.rate;
  if (play) audio.play().catch((e) => { if (e.name === "NotAllowedError") emit(); });
  else audio.pause();
  emit();
}
function fail(e) {
  holding = false; P.loading = false;
  P.error = e.code === "offline" ? "连不上，这一段还没有下载" : e.message || "这段音频放不出来";
  audio.loop = false; audio.pause();
  emit("error");
}
async function load(getUrl, now, start, play) {
  const my = ++gen;
  P.error = "";
  if (now) return apply(now, start, play);
  if (play) hold(); else { P.loading = true; audio.pause(); }
  emit();
  try {
    const url = await getUrl();
    if (my === gen) apply(url, start, play && wantPlay);
  } catch (e) { if (my === gen) fail(e); }
}

// ---------- 学习记录 ----------
export function addStudy(sec, n = 0) {
  store.update((S) => {
    const day = (S.days[dayKey()] ||= {});
    const me = day[store.deviceId()] || { sec: 0, n: 0 };
    day[store.deviceId()] = { sec: Math.round(me.sec + sec), n: me.n + n };
  });
}
export function savePos(force) {
  if (heardAcc >= 1 && (force || heardAcc >= 5)) { const sec = heardAcc; heardAcc = 0; addStudy(sec); }
  const t = P.track;
  if (P.mode !== "track" || !t || !ready || holding) return;
  const sig = `${t.lesson}|${t.k}|${Math.floor(t.t)}`;
  if (sig === saved) return; // 没动过就不改时间戳，免得旧设备盖掉别处的进度
  saved = sig;
  setPos(t.lesson, t.k, t.t);
}
function setPos(lesson, k, t) {
  store.update((S) => { S.pos[lesson] = { k, t: Math.round(t * 10) / 10, at: stamp(latestPosAt(S)) }; });
}
function markHeard(t) {
  if (store.S.heard[t.lesson]?.[t.k]) return;
  store.update((S) => { (S.heard[t.lesson] ||= {})[t.k] = Date.now(); });
  emit("heard");
}
export function lastPosition() {
  let best = null;
  for (const [lesson, p] of Object.entries(store.S.pos)) if (byId.has(lesson) && (!best || p.at > best.at)) best = { lesson, ...p };
  return best && trackFile(best) ? best : null;
}
// 打开页面、或读到别处更新的记录后：播放器没在放的话，停在最新位置上
export function restore() {
  if (P.mode === "walk" || P.mode === "lyric" || (!audio.paused && !holding)) return;
  const p = lastPosition();
  if (!p) return;
  if (P.track && P.track.lesson === p.lesson && P.track.k === p.k && Math.abs(P.track.t - p.t) < 2) return;
  gen++; P.mode = "idle"; holding = false; P.loading = false;
  P.track = { lesson: p.lesson, k: p.k, t: p.t };
  saved = `${p.lesson}|${p.k}|${Math.floor(p.t)}`;
  if (store.downloaded.has(trackFile(p).f)) prefetch(p);
  emit();
}

// ---------- 听课 ----------
export function playTrack(lesson, k, { start, play = true } = {}) {
  savePos(true);
  P.closed = false;
  const resume = store.S.pos[lesson]?.k === k ? store.S.pos[lesson].t : 0;
  const at = start ?? resume;
  P.mode = "track"; P.walk = null; P.track = { lesson, k, t: at };
  saved = `${lesson}|${k}|${Math.floor(at)}`;
  ready = false;
  const f = trackFile(P.track);
  setMeta();
  if (!f) return fail(new Error("这段音频还没有"));
  load(() => urlFor(f.f), instant(f.f), at, play);
  if (play) prefetch(neighbor(P.track, 1));
}
// 全都停下（要录音了）
export function pause() { back = false; if (holding) wantPlay = false; audio.pause(); emit(); }
export function toggle() {
  if (holding && P.mode !== "clip") { wantPlay = !wantPlay; wantPlay ? audio.play().catch(() => {}) : audio.pause(); return emit(); }
  if (P.mode === "clip" && back) { back = false; return audio.pause(); }
  if (P.lyric && (P.mode === "clip" || (P.mode === "lyric" && P.error) || (P.mode === "lyric" && P.lyric.resume))) return lyricLoad(true);
  if (P.mode === "clip" || P.mode === "idle" || P.error) {
    if (P.track) playTrack(P.track.lesson, P.track.k, { start: P.track.t });
    return;
  }
  if (audio.paused) {
    if (sleepAt && Date.now() >= sleepAt) setSleep(0);
    audio.play().catch(() => {});
  } else audio.pause();
}
// 播放条上的按钮说的是讲解或课文，不是中间插进来念的单词
export const mainPlaying = () => (P.mode === "clip" ? back : playing());
export const playing = () => (holding ? wantPlay : !audio.paused);
const lyricNow = () => P.lyric?.queue[P.lyric.ti];
// 播放条上还是那段对话，中间插进来一小段声音（单词、测验）时，进度停在原来的地方
const onLyric = () => P.mode === "lyric" || (!!P.lyric && (P.mode === "clip" || P.mode === "idle"));
export const time = () => (onLyric() ? (P.mode === "lyric" && ready ? audio.currentTime : P.lyric.t) : P.mode === "track" && ready ? audio.currentTime : P.track?.t || 0);
export const duration = () => ((P.mode === "track" || P.mode === "lyric") && ready && Number.isFinite(audio.duration) ? audio.duration : (onLyric() ? lyricNow()?.duration : trackFile(P.track)?.sec) || 0);
export function seekTo(t) {
  if (P.mode === "lyric") {
    t = Math.max(0, Math.min(t, duration() || t));
    P.lyric.t = t; P.lyric.si = Math.max(0, slotAt(lyricNow().slots, t));
    if (ready) audio.currentTime = t; else lyricLoad(playing());
    lyricMeta(); return emit("time");
  }
  if (!P.track) return;
  t = Math.max(0, Math.min(t, duration() || t));
  if (P.mode === "track" && ready) { audio.currentTime = t; P.track.t = t; emit("time"); }
  else playTrack(P.track.lesson, P.track.k, { start: t });
}
export const seekBy = (d) => seekTo(time() + d);
export function skip(dir) {
  if (P.mode === "walk") return walkStep(dir);
  if (P.mode === "lyric") return lyricStep(dir);
  if (!P.track) return;
  if (dir < 0 && time() > 5) return seekTo(0);
  const n = neighbor(P.track, dir);
  if (n) playTrack(n.lesson, n.k, { start: 0 });
}
export function setRate(r) {
  P.rate = r; try { localStorage.setItem("n1jp.rate", String(r)); } catch {}
  audio.defaultPlaybackRate = audio.playbackRate = r;
  emit();
}
export function setSleep(v) { // 0 关；分钟数；"end" 这一段放完停
  P.sleep = v; sleepAt = typeof v === "number" && v ? Date.now() + v * 60000 : 0;
  emit();
}

// ---------- 切片（点一下听原声、练习、走路练） ----------
const buffers = new Map(); // 路径 → Promise<{data, rate}>，只留两个（一课十几兆内存）
function decode(path) {
  let p = buffers.get(path);
  if (p) return p;
  p = (async () => {
    const bytes = await (await store.fileBlob(path)).arrayBuffer();
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const buf = await new Promise((ok, no) => new Ctx(1, 1, 22050).decodeAudioData(bytes, ok, () => no(new Error("这个浏览器读不了这段音频"))));
    return { data: buf.getChannelData(0), rate: buf.sampleRate };
  })();
  buffers.set(path, p);
  p.catch(() => buffers.delete(path));
  while (buffers.size > 2) buffers.delete(buffers.keys().next().value);
  return p;
}
const clips = new Map(); // key → {url, jaAt}
function keepClip(key, value) {
  clips.set(key, value);
  for (const [k, v] of clips) { if (clips.size <= 8) break; if (audio.src !== v.url) { URL.revokeObjectURL(v.url); clips.delete(k); } }
  return value;
}
const wavURL = (chunks, rate) => URL.createObjectURL(new Blob([toWav(chunks, rate)], { type: "audio/wav" }));
export const clipKey = (path, s, e) => `${path}#${s}-${e}`;
export async function prepareClip(path, s, e) {
  const key = clipKey(path, s, e);
  if (clips.has(key)) return clips.get(key);
  const { data, rate } = await decode(path);
  return clips.get(key) || keepClip(key, { url: wavURL([cut(data, rate, s, e), silence(0.15, rate)], rate) });
}
// 听着讲解的时候点了一下单词：念完接着放讲解（只在看课文、单词、语法的地方，由页面说了算）
let back = false, backOk = () => false;
export const resumeAfterClip = (fn) => { backOk = fn; };
export function playClip(path, s, e, title) {
  back = (P.mode === "track" ? playing() : P.mode === "clip" && back) && backOk();
  savePos(true);
  if (P.mode === "lyric") { if (ready) P.lyric.t = audio.currentTime; P.lyric.resume = true; }
  const key = clipKey(path, s, e);
  P.mode = "clip"; P.walk = null; P.clipKey = key; ready = false;
  setMeta(title);
  load(async () => (await prepareClip(path, s, e)).url, clips.get(key)?.url, 0, true);
}
export function stopClip() { if (P.mode === "clip") { back = false; gen++; holding = false; P.loading = false; audio.loop = false; audio.pause(); P.mode = "idle"; emit(); } }

// ---------- 走路练：中文 → 停一会儿（日语长度 × 1.5）→ 日语 → 下一句，整张卡拼成一个音频 ----------
const walkKey = (item) => `${item.follow ? "follow" : "walk"}:${opt("gap")}:${item.id}`;
const roomy = () => ({ s: .7, m: 1, l: 1.6 })[opt("gap")]; // 留给自己说的时间，在设置里调
async function prepareWalk(item) {
  const key = walkKey(item);
  if (clips.has(key)) return clips.get(key);
  const { data, rate } = await decode(item.path);
  const ja = cut(data, rate, item.js, item.je);
  if (item.follow) { // 跟读：放一句，留出跟读的时间
    const room = silence(((ja.length / rate) * 1.4 + 0.8) * roomy(), rate);
    return clips.get(key) || keepClip(key, { url: wavURL([ja, room], rate), jaAt: 0 });
  }
  const zh = cut(data, rate, item.zs, item.ze);
  const gap = silence((ja.length / rate) * 1.5 * roomy(), rate);
  return clips.get(key) || keepClip(key, { url: wavURL([zh, gap, ja, silence(1.2, rate)], rate), jaAt: (zh.length + gap.length) / rate });
}
export function startWalk(items) {
  savePos(true);
  P.closed = false;
  P.walk = { items, i: 0, jaAt: Infinity, ja: false, fails: 0 };
  P.mode = "walk";
  playWalk(0);
}
function playWalk(i) {
  const w = P.walk, n = w.items.length;
  w.i = ((i % n) + n) % n; w.ja = false; w.jaAt = Infinity; ready = false;
  const item = w.items[w.i], have = clips.get(walkKey(item));
  setMeta(item.zh);
  const my = gen + 1;
  load(async () => (await prepareWalk(item)).url, have?.url, 0, true).then(() => {
    if (my !== gen || P.walk !== w) return;
    if (P.error) { if (++w.fails < Math.min(n, 5)) playWalk(w.i + 1); return; }
    w.fails = 0;
    w.jaAt = clips.get(walkKey(item))?.jaAt ?? Infinity;
    prepareWalk(w.items[(w.i + 1) % n]).catch(() => {});
  });
  emit("walk");
}
export function walkStep(dir) { if (P.walk) playWalk(P.walk.i + dir); }
export function stopWalk() {
  if (P.mode !== "walk") return;
  savePos(true);
  gen++; holding = false; P.loading = false; audio.loop = false; audio.pause();
  P.mode = "idle"; P.walk = null; setMeta(); emit("walk");
}

// ---------- 歌词页：朗读版按句放，可跳过后两遍、循环 ----------
// lyric = { queue: [buildTrack 的结果 + lesson/path/title], ti: 第几条, si: 第几个 slot, t: 秒, meta: 放什么和范围, resume: 还没开始或被打断 }
const plainText = (r) => (typeof r === "string" ? r : Array.isArray(r) ? r.map((x) => (typeof x === "string" ? x : Array.isArray(x) ? x[0] : plainText(x?.r))).join("") : "");
function lyricMeta() {
  const x = lyricNow(), line = x?.lines[x.slots[P.lyric.si]?.i];
  if (line) setMeta(plainText(line.d.ja), x.title);
}
function lyricLoad(play) {
  const x = lyricNow();
  if (!x) return;
  P.mode = "lyric"; P.walk = null; P.lyric.resume = false; ready = false;
  lyricMeta();
  load(() => urlFor(x.path), instant(x.path), P.lyric.t, play);
}
export function playLyric(queue, { meta, ti = 0, si = 0, play = true } = {}) {
  if (!queue.length) return false;
  savePos(true);
  P.closed = false;
  const x = queue[ti] || queue[0];
  P.lyric = { queue, ti: queue.indexOf(x), si: Math.max(0, Math.min(si, x.slots.length - 1)), t: 0, meta, resume: !play };
  P.lyric.t = x.slots[P.lyric.si].start;
  if (play) lyricLoad(true);
  else { gen++; holding = false; P.loading = false; P.error = ""; audio.loop = false; audio.pause(); P.mode = "lyric"; P.walk = null; ready = false; emit(); }
  return true;
}
function lyricGo(si, play = true) {
  const x = lyricNow();
  if (si < 0) return;
  P.lyric.si = si; P.lyric.t = x.slots[si].start;
  if (ready && P.mode === "lyric") { audio.currentTime = P.lyric.t; if (play) audio.play().catch(() => {}); lyricMeta(); emit("line"); }
  else { lyricLoad(play); emit("line"); }
}
export function lyricTap(line) { if (P.lyric) lyricGo(firstSlotOf(lyricNow().slots, line)); }
export function lyricTrack(dir, play = true) {
  const L = P.lyric, ti = (L.ti + dir + L.queue.length) % L.queue.length;
  L.ti = ti; L.si = 0; L.t = L.queue[ti].slots[0].start;
  lyricLoad(play); emit("line");
}
export function lyricStep(dir) {
  const L = P.lyric, x = lyricNow(), j = stepLine(x, L.si, dir), go = playing() || L.resume;
  if (j >= 0) return lyricGo(j, go);
  const ti = L.ti + dir;
  if (!L.queue[ti]) return dir < 0 ? lyricGo(0, go) : undefined;
  L.ti = ti; L.si = dir > 0 ? 0 : L.queue[ti].slots.length - 1; L.t = L.queue[ti].slots[L.si].start;
  lyricLoad(go); emit("line");
}
export function setLoop(v = nextLoop(P.loop)) { P.loop = v; try { localStorage.setItem("n1jp.loop", v); } catch {} emit(); }
export function setOnce(v) { P.once = v; try { localStorage.setItem("n1jp.once", v ? "1" : "0"); } catch {} emit(); }
function lyricCheck() {
  if (P.mode !== "lyric" || !ready || holding || audio.paused) return;
  const L = P.lyric, x = lyricNow(), t = audio.currentTime;
  L.t = t;
  // 一遍模式下正停在第二、三遍上：直接去下一句
  if (P.once && x.slots[L.si]?.rep > 0 && P.loop !== "line") {
    const j = nextSlot(x.slots, L.si, true);
    if (j >= 0) return lyricGo(j);
  }
  const a = advance(x.slots, L.si, t, { once: P.once, loop: P.loop });
  if (!a) return;
  if (a.done) return lyricDone();
  L.si = a.slot;
  if (a.seek != null) { audio.currentTime = a.seek; L.t = a.seek; }
  lyricMeta(); emit("line");
}
function lyricDone() {
  const L = P.lyric;
  if (P.sleep !== "end" && L.ti + 1 < L.queue.length) return lyricTrack(1);
  if (P.sleep === "end") setSleep(0);
  L.si = 0; L.t = lyricNow().slots[0].start;
  audio.pause(); audio.currentTime = L.t; emit("line");
}
// 关掉播放条
export function close() {
  savePos(true);
  gen++; holding = false; P.loading = false; P.error = ""; audio.loop = false; audio.pause();
  P.mode = "idle"; P.walk = null; P.lyric = null; P.closed = true; ready = false;
  emit();
}

// ---------- 事件 ----------

function tick() {
  const now = performance.now();
  if (lastTick && !audio.paused && !holding && (P.mode === "track" || P.mode === "walk" || P.mode === "lyric")) heardAcc += Math.min(now - lastTick, 5000) / 1000;
  lastTick = now;
  if (sleepAt && Date.now() >= sleepAt && !audio.paused) { setSleep(0); wantPlay = false; audio.pause(); }
}
audio.addEventListener("loadedmetadata", () => {
  if (holding) return;
  if (pendingStart > 0 && pendingStart < audio.duration - 2) audio.currentTime = pendingStart;
  pendingStart = 0; ready = true;
  audio.playbackRate = P.rate;
  positionState(); emit();
});
audio.addEventListener("timeupdate", () => {
  tick();
  if (holding || !ready) return;
  if (P.mode === "track" && P.track) {
    P.track.t = audio.currentTime;
    if (audio.duration && audio.currentTime >= audio.duration * 0.95) markHeard(P.track);
    if (Date.now() - lastSave > 5000) { lastSave = Date.now(); savePos(); positionState(); }
  } else if (P.mode === "lyric") {
    lyricCheck();
    if (heardAcc >= 5) savePos();
  } else if (P.mode === "walk" && P.walk) {
    if (!P.walk.ja && audio.currentTime >= P.walk.jaAt) { P.walk.ja = true; emit("walk"); }
    if (heardAcc >= 5) savePos();
  }
  emit("time");
});
audio.addEventListener("play", () => { lastTick = performance.now(); if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing"; emit(); });
audio.addEventListener("pause", () => {
  if (holding) return;
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
  lastTick = 0;
  // 换文件时也会触发 pause，那时 ready 已经是 false
  if (ready && !audio.ended) { savePos(true); onPaused(); }
  emit();
});
audio.addEventListener("seeked", () => { if (!holding && ready) { if (P.mode === "track" && P.track) P.track.t = audio.currentTime; if (P.mode === "lyric") P.lyric.t = audio.currentTime; positionState(); emit("time"); } });
// 屏幕亮着时查得密一点，换句、跳过后两遍才卡得准；锁屏时靠 timeupdate
setInterval(() => { if (P.mode === "lyric" && !audio.paused) lyricCheck(); }, 90);
audio.addEventListener("ended", () => {
  if (holding) return;
  if (P.mode === "walk") {
    savePos(true);
    if (P.sleep === "end") { setSleep(0); return emit(); }
    return playWalk(P.walk.i + 1);
  }
  if (P.mode === "lyric") {
    // 最后一句一直到文件末尾
    savePos(true);
    const x = lyricNow(), L = P.lyric;
    if (P.loop === "line") { L.t = x.slots[L.si].start; return lyricLoad(true); }
    const j = nextSlot(x.slots, L.si, P.once);
    if (j >= 0) { L.si = j; L.t = x.slots[j].start; return lyricLoad(true); }
    if (P.loop === "track") { L.si = 0; L.t = x.slots[0].start; return lyricLoad(true); }
    if (L.ti + 1 < L.queue.length && P.sleep !== "end") return lyricTrack(1);
    if (P.sleep === "end") setSleep(0);
    L.si = 0; L.t = x.slots[0].start; L.resume = true;
    return emit("line");
  }
  if (P.mode === "clip" && back && P.track) { back = false; return playTrack(P.track.lesson, P.track.k, { start: Math.max(0, P.track.t - 1) }); }
  if (P.mode !== "track") return emit();
  const t = P.track;
  markHeard(t);
  savePos(true);
  const next = neighbor(t, 1);
  if (!next) { ready = false; t.t = 0; setPos(t.lesson, t.k, 0); P.mode = "idle"; return emit(); }
  setPos(next.lesson, next.k, 0);
  const stop = P.sleep === "end" || !isOn("next");
  if (P.sleep === "end") setSleep(0);
  ready = false;
  playTrack(next.lesson, next.k, { start: 0, play: !stop });
  onPaused();
});
audio.addEventListener("error", () => { if (!holding && audio.getAttribute("src")) fail(new Error("这段音频放不出来")); });

// ---------- 锁屏控件 ----------
function setMeta(clipTitle, clipArtist) {
  if (!("mediaSession" in navigator) || !window.MediaMetadata) return;
  const x = P.track && byId.get(P.track.lesson);
  let title = clipTitle, artist = clipArtist || "练习";
  if (P.mode === "walk") artist = "走路练";
  if (!clipTitle) {
    if (!x) return;
    title = `${x.unit.title} · ${trackLabel(x.lesson, P.track.k)}`;
    artist = unitName(x.unit);
  }
  navigator.mediaSession.metadata = new MediaMetadata({ title, artist, album: "0–N1 日语学习", artwork: [{ src: "icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" }] });
}
function positionState() {
  if (!navigator.mediaSession?.setPositionState || !Number.isFinite(audio.duration)) return;
  try { navigator.mediaSession.setPositionState({ duration: audio.duration, playbackRate: audio.playbackRate, position: Math.min(audio.currentTime, audio.duration) }); } catch {}
}
if ("mediaSession" in navigator) {
  const on = (name, fn) => { try { navigator.mediaSession.setActionHandler(name, fn); } catch {} };
  on("play", () => { if (holding || audio.paused) toggle(); });
  on("pause", () => { if (holding) wantPlay = false; audio.pause(); });
  on("seekbackward", (d) => (P.mode === "walk" || P.mode === "lyric" ? skip(-1) : seekBy(-(d.seekOffset || 15))));
  on("seekforward", (d) => (P.mode === "walk" || P.mode === "lyric" ? skip(1) : seekBy(d.seekOffset || 15)));
  on("previoustrack", () => skip(-1));
  on("nexttrack", () => skip(1));
  on("seekto", (d) => { if (P.mode === "track" || P.mode === "lyric") seekTo(d.seekTime); });
}
