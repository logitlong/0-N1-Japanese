// 目录、讲义、练习的读取和整理
import * as store from "./store.js";
import * as pl from "./player.js";
import { usable, lessonOfCard, settle, undone, dayKey } from "./srs.js";
import { mergeUnit, clipFinder, plain } from "./content.js";
import { catOf, timed, buildQueue, voicedTrack } from "./lyric.js";
import { stepProgress, gramPoints } from "./steps.js";
import { useTrack, partDone, gramName } from "./use-core.js";
import { loadSeen } from "./net-data.js";
import { toast, esc } from "./ui.js";
import { richHTML } from "./rich.js";

export const PREFERRED = ["ex", "fy", "n5", "n4", "n3", "n2", "n1"]; // 学习顺序：试听、发音，再从 N5 到 N1
export let kana = null; // 每个假名的声音：{ f, at: { ka: [起, 止] } }
export let catalog = null, catalogAt = 0, readyLevels = new Set();
const drillCache = new Map(), unitCache = new Map();
export const readLesson = (l) => store.loadJSON(`data/handouts/${l.id}.json`, catalog.version);
export let titles = {}; // 篇 id → 日语标题
export let useIndex = { units: {}, daily: [] }; // 哪些篇编好了新内容、每天的有哪几集
export const wordIds = new Set(), itemNames = new Map(); // 看过的篇里：哪些编号是单词；编号 → 日语
const optional = async (path) => { try { return await store.loadJSON(path, catalog.version); } catch { return null; } };
export const titleLang = (u) => (titles[u?.id] ? "ja" : "zh-CN");
// 试听的题目前面有“【发刊词】”这样的分类，单独拿出来
const TAG = /^(?:00\s*)?【(.+?)】\s*/;
export const titleTag = (u) => u?.title?.match(TAG)?.[1] || "";
const bareTitle = (u) => (u?.title || "").replace(TAG, "");
export const titleText = (u) => (titles[u?.id] ? plain(titles[u.id]) : bareTitle(u));
// 一篇叫什么：N3 初级 第 1 篇；试听没有顺序，写分类
export const placeName = (u) => (titleTag(u) ? `${u.level.name} · ${titleTag(u)}` : pl.unitName(u));
// 日语标题大字，中文小字在下面；没有日语标题的只有中文
export function titleHTML(u, { ruby } = {}) {
  const t = titles[u.id];
  if (!t) return `<span class="tzh only" lang="zh-CN">${esc(bareTitle(u))}</span>`;
  return `<span class="tja" lang="ja">${ruby ? richHTML(t) : esc(plain(t))}</span><span class="tzh" lang="zh-CN">${esc(u.title)}</span>`;
}
export async function loadCatalog() {
  catalog = await store.loadCatalog();
  catalogAt = Date.now();
  pl.setCatalog(catalog);
  drillCache.clear(); unitCache.clear();
  // 做好了哪几级写在 data/ready.json 里
  const ready = catalog ? await optional("data/ready.json") : null;
  readyLevels = new Set(Array.isArray(ready?.levels) ? ready.levels : []);
  titles = (catalog ? await optional("data/titles.json") : null) || {};
  await loadUseIndex();
}
// ---------- AI 编的新内容 ----------
export async function loadUseIndex() {
  let x = null; try { x = catalog && await store.loadJSON("data/use/index.json", store.LATEST); } catch {}
  useIndex = { units: x?.units || {}, daily: Array.isArray(x?.daily) ? x.daily : [] };
}
export async function loadUse(id) {
  const at = id.startsWith("daily/") ? useIndex.daily.find((x) => `daily/${x.date}` === id)?.at : useIndex.units[id];
  let doc = null; try { doc = at ? await store.loadJSON(`data/use/${id}.json`, at) : null; } catch {}
  if (!doc) return null;
  doc.items.forEach((x) => { if (x.t === "word") wordIds.add(x.id); itemNames.set(x.id, x.t === "gram" ? gramName(x.ja) : x.ja); });
  return doc;
}
// 从这一段开始放；每天的一集放完接着放以前的
export async function useQueue(id) {
  const days = useIndex.daily.map((x) => `daily/${x.date}`).reverse(), i = days.indexOf(id);
  const docs = await Promise.all((i >= 0 ? days.slice(i, i + 7) : [id]).map(async (x) => [x, await loadUse(x)]));
  return docs.filter(([, d]) => d).map(([x, d]) => useItem(d, x));
}
export const blindOf = (id) => !partDone(store.S.use[`${id}/listen`], "listen"); // 题没答完，先不给看文字
export const useItem = (doc, id) => ({ ...useTrack(doc, id), blind: () => blindOf(id) });
export const firstReady = () => PREFERRED.find((id) => readyLevels.has(id));

// 这一课的朗读版里没对上的，用补的声音：by 是别的课的编号（借来的原声）或 "tts"（电脑读音）
const withSound = (d) => (d.ok === false && d.alt?.f ? { ...d, ok: true, reps: null, ...d.alt } : d);
// 一课的全部条目（含 ok:false，算时间要用）
export async function rawDrills(id) {
  if (drillCache.has(id)) return drillCache.get(id);
  const x = pl.info(id);
  if (!x) return [];
  const list = await store.loadJSON(`data/drills/${id}.json`, catalog.version);
  const out = Array.isArray(list) ? list.filter((d) => d && typeof d.id === "string").map((d) => ({ ...withSound(d), lesson: id, cat: catOf(d, x.lesson.kind) })) : [];
  if (out.length) drillCache.set(id, out); // 没有的不记着：可能正在生成
  return out;
}
export const drillsOf = async (id) => (await rawDrills(id)).filter(usable);
export async function drillsFor(lessons) {
  const out = []; let failed = 0;
  await Promise.all(lessons.map(async (l, i) => { try { out[i] = await drillsOf(l.id); } catch { failed++; } }));
  return { drills: out.flat().filter(Boolean), failed };
}
// 学过的课：听过、听到一半、或练过
export function startedLessons() {
  const S = store.S, ids = new Set([...Object.keys(S.heard), ...Object.keys(S.pos), ...Object.keys(S.cards).filter((id) => S.cards[id].n > 0).map(lessonOfCard)]);
  return pl.lessons().filter((x) => ids.has(x.lesson.id) && readyLevels.has(x.level.id)).map((x) => x.lesson);
}

export const readFile = (d) => (d.by ? d.f : pl.info(d.lesson)?.lesson.read?.f);
export const voiceName = (d) => (d?.by === "tts" ? "电脑读音" : "原声");
export const hasTimes = (d, side) => !!(d && readFile(d) && Number.isFinite(d[`${side}s`]) && Number.isFinite(d[`${side}e`]) && d[`${side}e`] > d[`${side}s`]);
export const playSide = (d, side = "j") => { if (hasTimes(d, side)) pl.playClip(readFile(d), d[`${side}s`], d[`${side}e`], d.zh || "练习"); };
// 画面上出现过的条目，点喇叭时按 id 找
export const known = new Map();
export const remember = (list) => list.forEach((d) => known.set(d.id, d));

// 在课文、单词、例句旁边标会不会
export function mark(id, right, quiet) {
  const card = store.S.cards[id];
  let next = settle(card, right);
  if (!right && card && card.r === 0 && card.due > dayKey()) next = null;
  if (next) { store.update((S) => { S.cards[id] = next; }); pl.addStudy(0, 1); }
  else if (!quiet) toast("已经记过了，到时候会再考你");
  return store.S.cards[id]?.r;
}
export const unmark = (id, before) => store.update((S) => { S.cards[id] = undone(S.cards[id], before); });

// ---------- 一篇 ----------
export async function loadUnit(u) {
  const drills = new Map(), failed = [];
  const parts = await Promise.all(u.lessons.map(async (lesson) => {
    let handout = null;
    try { handout = lesson.handout ? await readLesson(lesson) : null; } catch (e) { failed.push(e.message); }
    try { drills.set(lesson.id, await drillsOf(lesson.id)); } catch (e) { failed.push(e.message); }
    return { lesson, handout };
  }));
  if (u.level.id === "fy" && !kana) try { kana = await store.loadJSON("data/kana.json", catalog.version); } catch (e) { failed.push(e.message); }
  await loadSeen(u.id);
  const content = mergeUnit(parts);
  const find = clipFinder(drills, u.lessons.map((l) => l.id));
  const all = [...drills.values()].flat();
  remember(all);
  // 卡片记录的名字：有原声条目就用它的 id，没有就用“课 + 文字指纹”，以后有了原声仍然对得上
  const idOf = (b) => find(b)?.id || (b?.key && b.lesson ? `${b.lesson}-${b.key}` : "");

  // 课文句子（整段的按句子拆开）
  const sentences = [];
  for (const b of content.text) {
    if (b.t === "text" && b.sents?.length) b.sents.forEach((x) => sentences.push({ ...x, t: "ex", lesson: b.lesson }));
    else if (b.t === "text" || b.t === "ex") sentences.push(b);
  }
  const words = content.words.filter((b) => b.t === "word");
  const points = gramPoints(content.gram);
  const gramEx = [];
  const walk = (list) => (list || []).forEach((b) => { if (b.t === "ex") gramEx.push(b); if (b.examples) walk(b.examples); });
  content.gram.forEach((g) => walk(g.items));
  const ids = (list) => [...new Set(list.map(idOf).filter(Boolean))];
  const info = {
    sentenceName: u.grouped ? "课文" : "句子",
    tracks: u.lessons.flatMap((l) => pl.tracksOf(l).map((t) => ({ lesson: l.id, k: t.k }))),
    textIds: ids(sentences), wordIds: ids(words), gramPoints: points.length, gramIds: ids(gramEx),
    drillIds: content.lead.length ? [] : all.map((d) => d.id), kana: content.lead.some((b) => b.t === "kana" && b.cells.length > 2) ? u.id : "", useId: useIndex.units[u.id] ? u.id : "",
  };
  words.forEach((b) => { const id = idOf(b); if (id) { wordIds.add(id); itemNames.set(id, plain(b.rich)); } });
  const p = { unit: u, parts, content, find, idOf, drills: all, sentences, words, points, info, failed: failed[0] || "" };
  unitCache.set(u.id, p);
  return p;
}
// 前面几课学过的假名（练习时「连前面学过的一起练」）
export async function kanaBefore(u) {
  const list = u.level.lessons.slice(0, u.level.lessons.findIndex((l) => l.id === u.lessons[0].id)).filter((l) => l.handout);
  return (await Promise.all(list.map((l) => readLesson(l).catch(() => null)))).flatMap((h) => h?.blocks || []);
}
export const cachedUnit = (id) => unitCache.get(id);
export const stepsOf = (p) => stepProgress(p.info, store.S);

export const lessonSec = (l) => pl.tracksOf(l).reduce((s, t) => s + (t.sec || 0), 0);
export const unitSec = (u) => u.lessons.reduce((s, l) => s + lessonSec(l), 0);
export function unitHeard(u) {
  let done = 0, total = 0;
  for (const l of u.lessons) for (const t of pl.tracksOf(l)) { total++; if (store.S.heard[l.id]?.[t.k]) done++; }
  return { done, total };
}
export const heardAll = (u) => { const h = unitHeard(u); return h.total > 0 && h.done === h.total; };

// 正在学的那一篇：最近听过或练过的；什么都没有就第一篇
export function currentUnit() {
  let best = null, at = 0;
  const open = (x) => x && readyLevels.has(x.level.id);
  for (const [id, p] of Object.entries(store.S.pos)) if (open(pl.info(id)) && p.at > at) { at = p.at; best = pl.info(id).unit; }
  for (const [id, c] of Object.entries(store.S.cards)) { const x = pl.info(lessonOfCard(id)); if (c.n > 0 && open(x) && c.at > at) { at = c.at; best = x.unit; } }
  if (best) return best;
  const level = firstReady();
  return pl.lessons().find((x) => (!level || x.level.id === level) && pl.tracksOf(x.lesson).length)?.unit || null;
}

// ---------- 歌词页要放的队列 ----------
// scope: unit（这一篇）| started（学过的）| level（整级）
export async function lyricQueue(what, scope, unit) {
  if (what === "use") return useQueue(scope); // 这时 scope 是哪一段：n3-g01 或 daily/日期
  let lessons = [];
  if (scope === "unit") lessons = unit?.lessons || [];
  else if (scope === "started") lessons = startedLessons();
  else lessons = unit?.level.lessons || [];
  const rows = await Promise.all(lessons.map(async (lesson) => {
    let drills = [];
    try { drills = await rawDrills(lesson.id); } catch {}
    const u = pl.info(lesson.id)?.unit;
    remember(drills.filter(usable));
    const title = u ? titleText(u) : lesson.title;
    if (!lesson.read) return { lesson, title, unitId: u?.id, ...voicedTrack(drills) }; // 发音篇没有朗读版：单词用电脑读音连着放
    return { lesson, drills: drills.filter((d) => !d.by && (d.ok !== false || timed({ ...d, ok: true }))), path: lesson.read?.f, duration: lesson.read?.sec, title: u ? titleText(u) : lesson.title, unitId: u?.id };
  }));
  return buildQueue(rows, what);
}
export const textOf = (rich) => plain(rich);
