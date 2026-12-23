// 数据层：课程内容、下载、学习记录。
// - 本机（网址是 localhost）：内容走本机服务；记录存在这台 Mac 上。不联网。
// - 线上版：用令牌从私有仓库读取；记录写到私有仓库 progress 分支。
//   在电脑上打开时借这台电脑的本机服务来用 AI（见下面 ai）；手机上没有。
// 令牌只放在 localStorage 和发给 api.github.com 的 Authorization 头里。
import { merge, normalize, changes, syncOnce } from "./merge.js";
import { github, encPath, AppError } from "./github.js";
export { AppError };

export const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
export const DEFAULT_REPO = "logitlong/0-N1-Japanese-study";
const K = { cfg: "n1jp.gh", state: "n1jp.progress", dev: "n1jp.device", catalog: "n1jp.catalog", dirty: "n1jp.dirty" };
// 名字里必须带冒号：同一网址下的别的应用会清掉不带冒号的缓存
const TEXT_CACHE = "n1jp:content";
const FILE_CACHE = "n1jp:files"; // 下载的音频和图片
const keyOf = (p) => `https://n1jp.cache/${p}`;
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

// ---------- AI 在哪 ----------
// 本机版：就是同一个服务。线上版：在电脑上打开时试一下这台电脑的服务，连上了 AI 就全都有；手机不试，也不显示。
const MAC = "http://127.0.0.1:4187";
const isPC = () => !(matchMedia("(pointer: coarse)").matches || /Android|iPhone|iPad|Mobile/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
// on：能用；pc：这台是电脑；off：试过了，没连上
export const ai = { on: LOCAL, base: LOCAL ? "" : MAC, pc: LOCAL || isPC(), off: false, onChange: () => {} };
const setAI = (on) => { if (ai.on === on && ai.off === !on) return; ai.on = on; ai.off = !on; ai.onChange(); };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
let finding = null;
// 没填令牌的人打开公开的网页，不去碰他的电脑。Chrome 第一次会问能不能访问这台设备上的服务，点允许之前请求一直等着
export function findAI(waits = [0, 1500, 4000, 10000]) { // 刚从学习地图点过来时，服务可能还在启动，多试几次
  if (LOCAL || ai.on || !ai.pc || !ghCfg()) return Promise.resolve(ai.on);
  return (finding ||= (async () => {
    let on = false;
    for (const ms of waits) {
      await wait(ms);
      try { on = (await (await fetch(`${MAC}/api/health`, { cache: "no-store", signal: AbortSignal.timeout(120000) })).json()).app === "n1jp"; } catch {}
      if (on) break;
    }
    finding = null;
    setAI(on);
    return on;
  })());
}
export const lostAI = () => { if (!LOCAL) setAI(false); };
// AI 刚编好的东西先从这台电脑读，不用等它传上去
const MADE = /^(data|audio)\/(quiz|use|daily)\//;

// ---------- 令牌 ----------
export function ghCfg() { try { const c = JSON.parse(ls.get(K.cfg)); return c?.token ? c : null; } catch { return null; } }
export function clearToken() { ls.del(K.cfg); }
export const ready = () => LOCAL || !!ghCfg();

const remote = () => {
  const c = ghCfg();
  if (!c) throw new AppError("还没有填令牌", "token");
  return github(c, (...args) => fetch(...args));
};
export async function saveToken(token, repo) {
  const cfg = { token, repo: repo || DEFAULT_REPO };
  await github(cfg, (...args) => fetch(...args)).check();
  if (!ls.set(K.cfg, JSON.stringify(cfg))) throw new AppError("浏览器不让保存（可能是无痕模式）");
}

async function fetchFile(path, signal) {
  if (LOCAL) {
    try { return await fetch(encPath(path), { cache: "no-cache", signal }); }
    catch (e) { if (e.name === "AbortError") throw e; throw new AppError("连不上本机服务", "offline"); }
  }
  if (ai.on && MADE.test(path)) {
    try { const r = await fetch(`${MAC}/${encPath(path)}`, { cache: "no-cache", signal }); if (r.ok) return r; }
    catch (e) { if (e.name === "AbortError") throw e; lostAI(); }
  }
  return remote().file(path, signal);
}

// ---------- 目录、讲义、练习 ----------
const openCache = async (name) => { try { return await caches.open(name); } catch { return null; } };
export let catalogError = "";

// 目录：能联网就用最新的，否则用本机存的
export async function loadCatalog() {
  catalogError = "";
  if (!ready()) return null;
  let saved = null;
  try { saved = JSON.parse(ls.get(K.catalog)); } catch {}
  try {
    const r = await fetchFile("data/catalog.json");
    if (r.status === 404) throw new AppError("课程目录还没有生成（缺少 data/catalog.json）", "missing");
    if (!r.ok) throw new AppError(`读取课程目录失败（${r.status}）`);
    const j = await r.json().catch(() => null);
    if (!Array.isArray(j?.levels)) throw new AppError("课程目录格式不对");
    ls.set(K.catalog, JSON.stringify(j));
    return j;
  } catch (e) {
    catalogError = e.message;
    return saved;
  }
}

// 讲义和练习按目录版本缓存；版本变了重新读，读不到时仍用旧的。没有这个文件返回 null。
// version 写 LATEST：随时会变的目录，每次都先读新的，没网才用存着的。
export const LATEST = null;
export async function loadJSON(path, version) {
  const cache = await openCache(TEXT_CACHE);
  const hit = await cache?.match(keyOf(path));
  if (!LOCAL && hit && version !== LATEST && hit.headers.get("x-version") === String(version)) return hit.json();
  try {
    const r = await fetchFile(path);
    if (r.status === 404) return null;
    if (!r.ok) throw new AppError(`读取失败（${r.status}）`);
    const text = await r.text();
    const j = JSON.parse(text);
    if (!LOCAL) try { await cache?.put(keyOf(path), new Response(text, { headers: { "x-version": String(version) } })); } catch {}
    return j;
  } catch (e) {
    if (hit) return hit.json();
    if (e instanceof SyntaxError) throw new AppError("这个文件的内容不完整");
    throw e;
  }
}

// ---------- 音频和图片 ----------
export const downloaded = new Map(); // 路径 → 字节数
export async function scanDownloads() {
  downloaded.clear();
  const cache = await openCache(FILE_CACHE);
  if (!cache) return;
  for (const req of await cache.keys()) {
    const res = await cache.match(req);
    downloaded.set(decodeURIComponent(req.url.slice(keyOf("").length)), Number(res?.headers.get("x-bytes")) || 0);
  }
}
export async function cachedBlob(path) {
  const hit = await (await openCache(FILE_CACHE))?.match(keyOf(encPath(path)));
  return hit ? hit.blob() : null;
}
const mime = (p) => ({ m4a: "audio/mp4", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" })[p.split(".").pop().toLowerCase()] || "application/octet-stream";
async function fetchBlob(path, signal, onBytes) {
  const r = await fetchFile(path, signal);
  if (r.status === 404) throw new AppError(mime(path).startsWith("image") ? "这张图片还没有" : "这段音频还没有", "missing");
  if (!r.ok) throw new AppError(`下载失败（${r.status}）`);
  const reader = r.body.getReader(), chunks = [];
  let n = 0;
  for (;;) {
    let step;
    try { step = await reader.read(); }
    catch (e) { if (e.name === "AbortError") throw e; throw new AppError("下载中断，请检查网络", "offline"); }
    if (step.done) break;
    chunks.push(step.value); n += step.value.length; onBytes?.(n);
  }
  return new Blob(chunks, { type: mime(path) });
}
export async function fileBlob(path) { return (await cachedBlob(path)) || fetchBlob(path); }

export async function saveFile(path, signal, onBytes) {
  if (downloaded.has(path)) return;
  const blob = await fetchBlob(path, signal, onBytes);
  signal?.throwIfAborted();
  const cache = await openCache(FILE_CACHE);
  if (!cache) throw new AppError("这个浏览器不让保存文件（可能是无痕模式）");
  try {
    await cache.put(keyOf(encPath(path)), new Response(blob, { headers: { "Content-Type": blob.type, "x-bytes": String(blob.size) } }));
  } catch (e) {
    if (e.name === "QuotaExceededError") throw new AppError("设备存储空间不够了。请删掉一些已下载的课再试。", "quota");
    throw new AppError("保存到本机失败：" + e.message);
  }
  downloaded.set(path, blob.size);
}
export async function removeFile(path) {
  await (await openCache(FILE_CACHE))?.delete(keyOf(encPath(path)));
  downloaded.delete(path);
}
export const persist = () => Promise.resolve(navigator.storage?.persist?.()).catch(() => false);

// ---------- 学习记录 ----------
export function deviceId() {
  let id = ls.get(K.dev);
  if (!id) { id = Math.random().toString(36).slice(2, 10); ls.set(K.dev, id); }
  return id;
}
const readState = () => { try { return normalize(JSON.parse(ls.get(K.state))); } catch { return normalize(null); } };
export let S = readState();
export const sync = { state: LOCAL || ghCfg() ? "idle" : "off", at: 0, error: "", onChange: () => {}, onData: () => {} };
let revision = 0;

function write() {
  S = merge(readState(), S); // 同一台设备开了两个页面时不互相覆盖
  if (!ls.set(K.state, JSON.stringify(S))) { sync.error = "本机存储已满，学习记录可能存不下来"; sync.onChange(); }
}
// 修改记录：fn(S) 改完马上存本机，之后再同步
export function update(fn) {
  S = merge(readState(), S); // 先接上另一个页面刚记的，再往上加，学习时间才不会少算
  fn(S);
  write();
  revision++;
  ls.set(K.dirty, "1");
  if (LOCAL) { clearTimeout(saveTimer); saveTimer = setTimeout(syncNow, 800); } // 本机版：改完很快就写进文件
}
let saveTimer = 0;
export const dirty = () => ls.get(K.dirty) === "1";
export let online = null; // 本机版：和手机共用记录的情况 { at, error }，没开就是 null
let inFile = null; // 记录文件里现在是什么样（上次读到或写进去的）
// 关页面时来不及先读后写：把还没写进文件的那几条直接发过去，本机服务自己合并
export function flush() {
  if (!LOCAL || !dirty()) return;
  const body = JSON.stringify({ add: true, state: changes(inFile, merge(readState(), S)) });
  fetch("api/progress", { method: "PUT", headers: { "Content-Type": "application/json" }, body, keepalive: new Blob([body]).size < 60000 }).catch(() => {});
}

async function pull() {
  if (!LOCAL) return remote().pull();
  const r = await fetch("api/progress", { cache: "no-store" }).catch(() => { throw new AppError("连不上本机服务", "offline"); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new AppError(j.error || "读取学习记录失败");
  inFile = j.state;
  online = j.online || null;
  return { sha: j.rev, state: j.state };
}
async function push(sha, state) {
  if (!LOCAL) return remote().push(sha, state);
  const body = JSON.stringify({ rev: sha, state });
  const put = (keepalive) => fetch("api/progress", { method: "PUT", headers: { "Content-Type": "application/json" }, body, keepalive });
  // keepalive：关页面时也发完。浏览器只许 64 KB（按字节算，日语一个字 3 个字节），超了会直接失败，那就普通地发
  const r = await (new Blob([body]).size < 40000 ? put(true).catch(() => put(false)) : put(false))
    .catch(() => { throw new AppError("连不上本机服务", "offline"); });
  if (r.status === 409) return "conflict";
  if (!r.ok) throw new AppError((await r.json().catch(() => ({}))).error || "保存学习记录失败");
  inFile = state;
  return "ok";
}

let busy = null;
export function syncNow() {
  if (!ready()) { sync.state = "off"; sync.onChange(); return Promise.resolve(); }
  if (busy) return busy;
  busy = (async () => {
    sync.state = "syncing"; sync.onChange();
    const rev = revision;
    let changed = false;
    try {
      await syncOnce({
        pull, push,
        get: () => merge(readState(), S),
        set: (m) => { const before = JSON.stringify(S); S = merge(S, m); changed ||= JSON.stringify(S) !== before; write(); },
      });
      if (rev === revision) ls.del(K.dirty);
      sync.state = "ok"; sync.at = Date.now(); sync.error = "";
    } catch (e) {
      sync.state = "error";
      sync.error = LOCAL ? `记录暂时没写进文件：${e.message}` : e.code === "offline" || navigator.onLine === false ? "现在没有网络，联网后自动同步" : e.message;
    } finally {
      busy = null;
      sync.onChange();
      if (changed) sync.onData();
    }
  })();
  return busy;
}
