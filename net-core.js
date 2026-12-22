// 词和语法连成网：找组、筛选、排题（纯函数）
import { plain } from "./content.js";
export const NOTE_VIEWS = [["outline", "大纲"], ["map", "导图"], ["gram", "语法归类"], ["word", "易混词"]];
export const KINDS = { near: "意思相近", sound: "读音、写法相近", pair: "自动词和他动词", family: "放在一起记" };
export const bare = (w) => String(w ?? "").replace(/[～〜—\-…\s]/g, "").split(/[／/]/)[0];

// 语法按编号找；单词按写法找（同一个词在几篇里编号不同）
export function indexNet(groups) {
  const gram = new Map(), word = new Map(), byId = new Map();
  const put = (m, k, g) => { if (!m.has(k)) m.set(k, []); if (!m.get(k).includes(g)) m.get(k).push(g); };
  for (const g of groups || []) {
    byId.set(g.id, g);
    for (const m of g.members) if (!m.out) put(g.t === "gram" ? gram : word, g.t === "gram" ? m.id : bare(m.ja), g);
  }
  return { gram, word, byId, list: groups || [] };
}
export const groupsOf = (ix, t, key) => (t === "gram" ? ix.gram.get(key) : ix.word.get(bare(key))) || [];
// 学到了没有：learned 是学过的篇；教材外面的词算学过
export const learnedOf = (g, learned) => g.members.filter((m) => !m.out && learned.has(m.unit)).length;
// 哪一级的组。早先做的没写，都是 N3
export const levelOfGroup = (g) => g.level || "n3";
export const levelsIn = (list, t) => ["n5", "n4", "n3", "n2", "n1"].filter((lv) => list.some((g) => g.t === t && levelOfGroup(g) === lv));
export function filterGroups(list, { t, q = "", learned = null, level = "" } = {}) {
  const k = q.trim().toLowerCase();
  return list.filter((g) => g.t === t && (!level || levelOfGroup(g) === level) && (!learned || learnedOf(g, learned) > 0) && (!k || [g.name, plain(g.tip), ...g.members.flatMap((m) => [m.ja, m.kana, m.zh])].some((x) => String(x || "").toLowerCase().includes(k))));
}
// 按类别分成几段，没有的不出现；语法只有一段
export function sections(list) {
  const order = ["gram", ...Object.keys(KINDS)];
  return order.map((k) => ({ kind: k, name: KINDS[k] || "", groups: list.filter((g) => (KINDS[g.kind] ? g.kind : "gram") === k) })).filter((s) => s.groups.length);
}
// 考考我：一组里的题；res 是做过的结果
export const runOf = (g) => g.pick.map((item, n) => ({ id: `net/${g.id}`, n, item, f: g.audio, from: g.name }));
export function doneOf(g, rec) { // 做到哪了：对了几题、做了几题；题目换过就不算
  const res = rec?.id === String(g.at || g.id) ? rec.res || {} : {};
  const all = Object.values(res);
  return { n: g.pick.length, done: all.length, right: all.filter((x) => x.l === "good").length };
}
// 随机考：先抽没做过的和错过的，每组最多一题
export function mixRun(list, quiz, n = 10, rand = Math.random) {
  const pool = list.filter((g) => g.pick.length).map((g) => {
    const res = quiz?.[`net/${g.id}`]?.res || {}, qs = runOf(g);
    const rank = (q) => (res[q.n] ? (res[q.n].l === "good" ? 2 : 0) : 1);
    const best = qs.map((q) => ({ q, r: rank(q) + rand() * 0.9 })).sort((a, b) => a.r - b.r)[0];
    return best;
  });
  return pool.sort((a, b) => a.r - b.r).slice(0, n).map((x) => x.q);
}
// 单词卡上的一句提示：和谁容易混；没有就说别处出现过几次
export function moreText(groups, ja, seen) {
  const me = bare(ja), mates = [...new Set(groups.flatMap((g) => g.members.map((m) => m.ja)))].filter((x) => bare(x) !== me);
  if (mates.length) return { kind: "mix", mates: mates.slice(0, 3), rest: Math.max(0, mates.length - 3) };
  const n = (seen?.course?.length || 0) + (seen?.use?.length || 0) + (seen?.real?.length || 0);
  return n ? { kind: "seen", n } : null;
}
