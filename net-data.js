// 易混组、每个词还在哪里出现过：读取
import * as store from "./store.js";
import * as data from "./data.js";
import { indexNet, groupsOf, levelOfGroup } from "./net-core.js";

let index = {}, ix = indexNet([]), loading = null;
const seen = new Map(); // 篇 → { 词的编号: { course, use, real } }
const read = async (path, v) => { try { return await store.loadJSON(path, v); } catch { return null; } };
export const net = () => ix;
export const loadNet = () => (loading ||= (async () => {
  index = (await read("data/net/index.json", store.LATEST)) || {};
  const doc = index.at ? await read("data/net/groups.json", index.at) : null;
  // 还没做完的级不出现
  if (doc?.groups) ix = indexNet(doc.groups.filter((g) => data.readyLevels.has(levelOfGroup(g)))); else loading = null; // 这次没读到，下次再读
  return ix;
})());
export async function loadSeen(unit) {
  await loadNet();
  if (seen.has(unit) || !index.seen?.includes(unit)) return;
  const doc = await read(`data/net/seen/${unit}.json`, index.at);
  if (doc) seen.set(unit, doc);
}
export const seenOf = (unit, id) => seen.get(unit)?.[id] || null;
export const wordGroups = (ja) => groupsOf(ix, "word", ja);
export const gramGroups = (id) => groupsOf(ix, "gram", id);
