// 学习台五步的进度、复习要出哪些卡（纯函数）
import { plan, usable } from "./srs.js";
import { catOf } from "./lyric.js";
import { UNIT_PARTS, useDone } from "./use-core.js";

export const STEP_NAMES = { listen: "听", kana: "假名", text: "课文", words: "单词", gram: "语法", drill: "练", use: "用" };

// info: { sentenceName, tracks:[{lesson,k}], textIds, wordIds, gramPoints, gramIds, drillIds }
export function stepProgress(info, S) {
  const known = (ids) => ids.filter((id) => S.cards[id]?.r === 1).length;
  const tried = (ids) => ids.filter((id) => S.cards[id]?.n > 0).length;
  const out = [];
  const add = (key, name, done, total, label) => out.push({ key, name, done, total, label, complete: total > 0 && done >= total });
  const heard = info.tracks.filter((t) => S.heard[t.lesson]?.[t.k]).length;
  add("listen", STEP_NAMES.listen, heard, info.tracks.length, `${heard}/${info.tracks.length}`);
  // 发音篇有假名表的课：练习一轮对八成算做完
  if (info.kana) { const r = S.use[`${info.kana}/kana`], n = r?.n || 10; add("kana", STEP_NAMES.kana, r?.right || 0, Math.ceil(n * 0.8), r ? `练习 ${r.right}/${n}` : "看表、练习"); }
  if (info.textIds.length) add("text", info.sentenceName || STEP_NAMES.text, tried(info.textIds), info.textIds.length, `${tried(info.textIds)}/${info.textIds.length}`);
  if (info.wordIds.length) add("words", STEP_NAMES.words, known(info.wordIds), info.wordIds.length, `认识 ${known(info.wordIds)}/${info.wordIds.length}`);
  if (info.gramPoints) {
    const n = tried(info.gramIds);
    add("gram", STEP_NAMES.gram, n, info.gramIds.length, info.gramIds.length ? `${n}/${info.gramIds.length}` : `${info.gramPoints} 个`);
  }
  // 编好了新内容的篇，最后一步是「用」；「练」（念原句）还在，不算进度
  if (info.useId) { const n = useDone(S.use, info.useId); add("use", STEP_NAMES.use, n, UNIT_PARTS.length, `${n}/${UNIT_PARTS.length}`); }
  else if (info.drillIds.length) add("drill", STEP_NAMES.drill, tried(info.drillIds), info.drillIds.length, `${tried(info.drillIds)}/${info.drillIds.length}`);
  return out;
}
export const currentStep = (steps) => steps.find((s) => !s.complete) || steps.at(-1);
export const stepAfter = (steps, key) => steps[steps.findIndex((s) => s.key === key) + 1] || null;

// 语法卡合并成“一屏一个语法点”：没有编号、也没有自己的说明的卡，跟着前一个
export function gramPoints(cards) {
  const out = [];
  for (const c of cards || []) {
    const last = out.at(-1), hasEx = (g) => (g.items || []).some((x) => x.t === "ex" || x.examples?.length);
    // 几个相近的语法一起讲、例句只放在最后一个下面的（やすい、にくい、づらい），合成一屏
    const together = last && (c.n == null || c.n === last.n) && ![last, ...last.more].some(hasEx);
    const own = !last || (!together && (c.n != null || (c.items || []).some((x) => x.t === "note" || x.notes?.length)));
    if (own) out.push({ ...c, more: [] }); else out.at(-1).more.push(c);
  }
  return out;
}

// 复习队列。drills 带 cat（words / examples / text）。cat = "all" 是混合
export function reviewSet(drills, cards, { cat = "all", limit, now } = {}) {
  const list = drills.filter((d) => usable(d) && (cat === "all" || d.cat === cat));
  return plan(list, cards, now, limit);
}
export function reviewCounts(drills, cards, opts = {}) {
  // 新卡每天有上限，按混合队列算一次再分类，几项加起来等于总数
  const q = reviewSet(drills, cards, opts).queue;
  const n = { all: q.length, words: 0, examples: 0, text: 0 };
  for (const d of q) n[d.cat]++;
  return n;
}
export const wrongOnes = (drills, cards) => [...new Map(drills.filter((d) => usable(d) && cards[d.id]?.r === 0).map((d) => [d.id, d])).values()];
export const withCat = (drills, kind) => drills.map((d) => ({ ...d, cat: catOf(d, kind) }));

// 连续学了几天（今天还没学的话，从昨天往前数）
export function streak(days, today, addDays) {
  const has = (k) => Object.values(days[k] || {}).some((d) => d.sec > 0 || d.n > 0);
  let k = has(today) ? today : addDays(today, -1), n = 0;
  while (has(k)) { n++; k = addDays(k, -1); }
  return n;
}
export const daySum = (days, k) => Object.values(days[k] || {}).reduce((s, d) => ({ sec: s.sec + (d.sec || 0), n: s.n + (d.n || 0) }), { sec: 0, n: 0 });
