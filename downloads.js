// 下载、令牌：只有线上版用得到
import * as store from "./store.js";
import * as pl from "./player.js";
import * as data from "./data.js";
import { safePath } from "./render.js";
import { savedPaper } from "./quiz.js";
import { loadSeen } from "./net-data.js";
import { $, $$, I, esc, mb, toast, ACTS } from "./ui.js";

const jobs = new Map(); // 课 id → {done, total, ctrl, state, error}
let queue = Promise.resolve();
const lessonBytes = (l) => pl.tracksOf(l).reduce((s, f) => s + (f.bytes || 0), 0);
const downState = (l) => { const f = pl.tracksOf(l), n = f.filter((x) => store.downloaded.has(x.f)).length; return n && n === f.length ? "all" : n ? "some" : "none"; };
const imagesOf = (h) => {
  const out = [];
  const add = (f) => { if (safePath(f)) out.push(f); };
  const walk = (list) => (list || []).forEach((b) => { if (b?.t === "img") add(b.f); if (b?.img) [].concat(b.img).forEach(add); if (b?.items) walk(b.items); if (b?.cells) walk(b.cells); });
  walk(h?.blocks);
  return out;
};
// 一篇里除了讲解和朗读版还要存的：「用」的对话、测验卷子和它们的声音
async function extrasOf(u) {
  const doc = await data.loadUse(u.id), q = await savedPaper(u.id);
  const paper = q ? await store.loadJSON(`data/quiz/${q.id}.json`, q.id).catch(() => null) : null;
  await loadSeen(u.id);
  return [doc?.audio?.f, paper?.audio].filter(Boolean);
}
function download(lessons) {
  store.persist();
  for (const l of lessons) {
    if (["wait", "run"].includes(jobs.get(l.id)?.state) || downState(l) === "all") continue;
    const job = { state: "wait", done: 0, total: lessonBytes(l), ctrl: new AbortController(), error: "" };
    jobs.set(l.id, job);
    queue = queue.then(() => runJob(l, job));
  }
  refreshDownloads();
}
async function runJob(l, job) {
  if (job.ctrl.signal.aborted) return;
  job.state = "run"; refreshDownloads();
  try {
    const handout = l.handout ? await data.readLesson(l) : null;
    const drills = await data.rawDrills(l.id);
    let before = 0;
    for (const f of pl.tracksOf(l)) {
      await store.saveFile(f.f, job.ctrl.signal, (n) => { job.done = before + n; refreshDownloads(true); });
      before += f.bytes || 0; job.done = before; refreshDownloads();
    }
    for (const f of imagesOf(handout)) await store.saveFile(f, job.ctrl.signal);
    for (const f of new Set([...drills.filter((d) => d.by).map((d) => d.f), ...drills.map((d) => d.seq?.f).filter(Boolean)])) if (!store.downloaded.has(f)) await store.saveFile(f, job.ctrl.signal); // 补的声音
    if (data.kana && l.id.startsWith("fy-") && !store.downloaded.has(data.kana.f)) await store.saveFile(data.kana.f, job.ctrl.signal);
    for (const f of await extrasOf(pl.info(l.id).unit)) if (!store.downloaded.has(f)) await store.saveFile(f, job.ctrl.signal);
    jobs.delete(l.id);
  } catch (e) {
    if (job.ctrl.signal.aborted) jobs.delete(l.id);
    else {
      job.state = "error"; job.error = e.message; toast(e.message);
      if (["quota", "offline", "token"].includes(e.code)) for (const j of jobs.values()) if (j.state === "wait") { j.ctrl.abort(); j.state = "error"; j.error = e.message; }
    }
  }
  refreshDownloads();
}
const cancelDownload = (lessons) => { for (const l of lessons) { jobs.get(l.id)?.ctrl.abort(); jobs.delete(l.id); } refreshDownloads(); };
async function removeLessons(lessons) {
  cancelDownload(lessons);
  for (const l of lessons) {
    let handout = null;
    try { if (l.handout && downState(l) !== "none") handout = await data.readLesson(l); } catch {}
    for (const f of [...pl.tracksOf(l).map((x) => x.f), ...imagesOf(handout)]) await store.removeFile(f);
  }
  for (const u of new Set(lessons.map((l) => pl.info(l.id).unit))) for (const f of await extrasOf(u).catch(() => [])) await store.removeFile(f);
  refreshDownloads();
}
const lessonsFor = (key) => {
  const [kind, id] = key.split(":");
  return (kind === "level" ? data.catalog?.levels.find((v) => v.id === id)?.lessons : pl.unit(id)?.lessons) || [];
};
export function downloadBox(key) {
  const lessons = lessonsFor(key);
  if (store.LOCAL || !lessons.length) return "";
  const js = lessons.map((l) => jobs.get(l.id)).filter(Boolean);
  const active = js.filter((j) => j.state !== "error");
  const total = lessons.reduce((s, l) => s + lessonBytes(l), 0);
  const have = lessons.reduce((s, l) => s + pl.tracksOf(l).reduce((n, f) => n + (store.downloaded.get(f.f) || 0), 0), 0);
  const any = lessons.some((l) => downState(l) !== "none"), all = lessons.every((l) => downState(l) === "all");
  const k = esc(key);
  if (active.length) {
    const running = active.reduce((s, j) => s + (j.state === "run" ? j.done : 0), 0);
    const done = lessons.filter((l) => downState(l) === "all").reduce((s, l) => s + lessonBytes(l), 0) + running;
    return `<div class="dl"><progress max="${total || 1}" value="${done}"></progress><span class="muted">正在下载 ${mb(done)} / ${mb(total)}</span><button class="btn quiet" data-act="dl-cancel" data-key="${k}">取消</button></div>`;
  }
  const err = js.find((j) => j.state === "error");
  return `<div class="dl">${err ? `<span class="warn">${esc(err.error)}</span>` : `<span class="muted">${all ? `已下载 ${mb(have)}` : any ? `下载了一部分 ${mb(have)} / ${mb(total)}` : `没下载，共 ${mb(total)}`}</span>`}
    ${all ? "" : `<button class="btn soft" data-act="dl" data-key="${k}">${I.down}下载</button>`}
    ${any ? `<button class="btn quiet" data-act="dl-del" data-key="${k}">删除</button>` : ""}</div>`;
}
let dlTimer = 0;
function refreshDownloads(throttled) {
  const draw = () => {
    dlTimer = 0;
    $$("[data-dl]").forEach((el) => { el.innerHTML = downloadBox(el.dataset.dl); });
    const used = $("#used");
    if (used) used.textContent = mb([...store.downloaded.values()].reduce((a, b) => a + b, 0));
  };
  if (!throttled) return draw();
  dlTimer ||= setTimeout(draw, 400);
}
function tokenHTML() {
  const c = store.ghCfg();
  if (c) return `<p>已经填好令牌，读的是 <b>${esc(c.repo)}</b>。</p><button class="btn quiet" data-act="token-clear">从这台设备删掉令牌</button>`;
  return `<ol><li>打开 <a class="link" href="https://github.com/settings/personal-access-tokens/new?name=0-N1-Japanese&contents=write" target="_blank" rel="noopener noreferrer">GitHub 建令牌的页面</a>，用你自己的账号登录。</li>
    <li>Expiration 是有效期，选你觉得合适的，到期要重建一个。</li><li>Repository access 选 Only select repositories，只勾 0-N1-Japanese-study。</li><li>Permissions 里要有 Contents，写着 Read and write。没有就点 Add permissions 加上。</li><li>点 Generate token，复制那串字符，贴到下面。每台设备只用填一次。</li></ol>
    <form id="tokenform"><label>令牌<input id="token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
    <label>仓库<input id="repo" type="text" value="${store.DEFAULT_REPO}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <button class="btn primary" type="submit">保存</button><p class="warn" id="tokenmsg" role="alert"></p></form>`;
}
// 设置页里只有线上版才有的两组
export function onlineGroups() {
  const levels = (data.catalog?.levels || []).filter((v) => data.readyLevels.has(v.id)).map((v) => `<div class="lv"><strong>${esc(v.name)}</strong><div data-dl="level:${esc(v.id)}">${downloadBox(`level:${v.id}`)}</div></div>`).join("");
  const units = (data.catalog?.levels || []).flatMap((v) => pl.unitsOf(v.id)).filter((u) => u.lessons.some((l) => downState(l) !== "none"));
  return {
    token: ["token", "令牌", I.gear, tokenHTML()],
    down: ["down", "下载到这台设备", I.down, `<p class="muted">下载过的课没有网络也能学。也可以在每一篇的「听」里只下载那一篇。现在一共占 <b id="used">${mb([...store.downloaded.values()].reduce((a, b) => a + b, 0))}</b>。</p>${levels}
      ${units.length ? `<details><summary>已下载的课（${units.length}）</summary>${units.map((u) => `<div class="lv"><span lang="ja">${esc(pl.unitName(u))} · ${esc(u.title)}</span><div data-dl="unit:${esc(u.id)}">${downloadBox(`unit:${u.id}`)}</div></div>`).join("")}</details>` : ""}`],
  };
}
let armed = null;
ACTS.dl = (b) => download(lessonsFor(b.dataset.key));
ACTS["dl-cancel"] = (b) => cancelDownload(lessonsFor(b.dataset.key));
ACTS["dl-del"] = (b) => { // 点两下才删
  if (armed === b) { armed = null; return removeLessons(lessonsFor(b.dataset.key)); }
  armed = b; b.textContent = "再点一次删除";
  setTimeout(() => { if (armed === b) { armed = null; b.textContent = "删除"; } }, 4000);
};
