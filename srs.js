// 间隔复习（纯函数）
import { stamp } from "./merge.js";

export const INTERVALS = [1, 3, 7, 14, 30, 60];
export const NEW_PER_DAY = 20;

export const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const addDays = (key, n) => {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dayKey(d.getTime());
};
// n 是练过几次；撤销以后回到“没练过”的，n 是 0（留着这一条，和别的设备合并时才不会被旧记录盖回来）
export const done = (card) => !!card && card.n > 0;
export const undone = (now, before) => (done(before) ? { ...before, at: stamp(now?.at) } : { n: 0, at: stamp(now?.at) });
export const usable = (d) => !!d && d.ok !== false && typeof d.id === "string";
export const lessonOfCard = (id) => id.slice(0, id.lastIndexOf("-"));

// 返回新的卡片记录；还没到期又答对了，返回 null（不提前升级）
export function answer(old, right, now = Date.now()) {
  const today = dayKey(now), card = done(old) ? old : null;
  if (card && right && card.due > today) return null;
  const lv = right && card ? Math.min(card.lv + 1, INTERVALS.length - 1) : 0;
  return { lv, due: addDays(today, INTERVALS[lv]), r: right ? 1 : 0, n: (card?.n || 0) + 1, ok: (card?.ok || 0) + (right ? 1 : 0), at: stamp(old?.at, now) };
}

// 记到卡片上的：和 answer 一样，只是还没到期就说对了的，也从“不认识”里移出来（级别和日期不动）
export function settle(old, right, now = Date.now()) {
  const next = answer(old, right, now);
  return next || (old && old.r !== 1 ? { ...old, r: 1, at: stamp(old.at, now) } : null);
}

// 今天要练的：到期的旧卡 + 还没超过每日上限的新卡
export function plan(drills, cards, now = Date.now(), limit = NEW_PER_DAY) {
  const today = dayKey(now);
  const newToday = Object.values(cards).filter((c) => c.n === 1 && dayKey(c.at) === today).length;
  const all = [...new Map(drills.filter(usable).map((d) => [d.id, d])).values()];
  const due = all.filter((d) => done(cards[d.id]) && cards[d.id].due <= today).sort((a, b) => cards[a.id].due.localeCompare(cards[b.id].due));
  const fresh = all.filter((d) => !done(cards[d.id])).slice(0, Math.max(0, limit - newToday));
  return { due, fresh, queue: [...due, ...fresh] };
}
