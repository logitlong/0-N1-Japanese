// 歌词页的时间表和队列（纯函数，不碰浏览器）。
// 一条 = 一课朗读版里选出来的句子；slot = 录音里“某一句的某一遍”。课文是整篇念两遍，单词、例句是一句连念三遍，都按录音顺序排。
const num = Number.isFinite;

export const repsOf = (d) => {
  const r = (Array.isArray(d?.reps) ? d.reps : []).filter((x) => Array.isArray(x) && num(x[0]) && num(x[1]) && x[1] > x[0]);
  if (r.length) return r;
  return num(d?.js) && num(d?.je) && d.je > d.js ? [[d.js, d.je]] : [];
};
export const timed = (d) => !!d && d.ok !== false && repsOf(d).length > 0;

// 单词 / 例句 / 课文句子：课文那一课（和不分课型的 N5、N4）里的句子算课文，其余句子算例句
export const catOf = (d, kind) => (d?.type === "word" ? "words" : !kind || kind === "课文" ? "text" : "examples");

// drills：一课的全部条目；返回 { lines, slots }。用全部条目算每一遍的终点，再挑出要放的那些
export function buildTrack(drills, { what, kind, duration = 0 } = {}) {
  const all = [];
  for (const d of drills || []) {
    repsOf(d).forEach(([s, e], rep) => {
      const zs = rep === 0 && num(d.zs) && d.zs < s && d.ok !== false ? d.zs : s;
      all.push({ d, rep, start: zs, js: s, je: e });
    });
  }
  all.sort((a, b) => a.start - b.start || a.rep - b.rep);
  const lines = [], slots = [], index = new Map();
  all.forEach((x, i) => {
    if (x.d.ok === false || (what && catOf(x.d, kind) !== what)) return;
    if (!index.has(x.d.id)) { index.set(x.d.id, lines.length); lines.push({ d: x.d, reps: repsOf(x.d).length }); }
    // 到下一遍开始为止；后面隔得太远（中间有对不上的内容）就念完稍停一下
    const next = all[i + 1]?.start ?? (duration || x.je + 1.5);
    const cap = x.je + Math.max(4, x.je - x.js + 2);
    slots.push({ i: index.get(x.d.id), rep: x.rep, start: x.start, js: x.js, je: x.je, end: Math.max(x.je, Math.min(next, cap)) });
  });
  return { lines, slots };
}

// 正在念哪个 slot：最后一个已经开始的；还没开始返回 -1
export function slotAt(slots, t) {
  let k = -1;
  for (let i = 0; i < slots.length; i++) if (t >= slots[i].start - 0.05) k = i;
  return k;
}
// 一遍模式里只走每句的第一遍
const usableSlot = (s, once) => !once || s.rep === 0;
export const slotStop = (s, once) => (once ? Math.min(s.je + 0.6, s.end) : s.end);
export function nextSlot(slots, i, once) {
  for (let j = i + 1; j < slots.length; j++) if (usableSlot(slots[j], once)) return j;
  return -1;
}
// 这一句连着的几遍：[头, 尾]
export function groupOf(slots, i, once) {
  let a = i, b = i;
  if (!once) {
    while (a > 0 && slots[a - 1].i === slots[i].i) a--;
    while (b < slots.length - 1 && slots[b + 1].i === slots[i].i) b++;
  }
  return [a, b];
}
export const firstSlotOf = (slots, line) => slots.findIndex((s) => s.i === line);

// 放到 t 的时候要做什么。返回 null = 接着放；{slot, seek} = 换到那一遍（seek 为 null 表示本来就连着，不用跳）；{done:true} = 这一条放完了
// loop: "off" 不循环 | "line" 这一句 | "track" 整条
export function advance(slots, i, t, { once = false, loop = "off" } = {}) {
  const s = slots[i];
  if (!s || t < slotStop(s, once) - 0.04) return null;
  const to = (j) => ({ slot: j, seek: Math.abs(slots[j].start - t) > 0.35 ? slots[j].start : null });
  if (loop === "line") {
    const [a, b] = groupOf(slots, i, once);
    return i < b ? to(i + 1) : { slot: a, seek: slots[a].start };
  }
  const j = nextSlot(slots, i, once);
  if (j >= 0) return to(j);
  if (loop === "track") return { slot: 0, seek: slots[0].start };
  return { done: true };
}
// 上一句 / 下一句：按屏幕上的顺序；到头返回 -1
export function stepLine(track, i, dir) {
  const line = (track.slots[i]?.i ?? (dir > 0 ? -1 : 1)) + dir;
  return line < 0 || line >= track.lines.length ? -1 : firstSlotOf(track.slots, line);
}
export const LOOPS = ["off", "line", "track"];
export const LOOP_NAMES = { off: "不循环", line: "这一句", track: "整条" };
export const nextLoop = (m) => LOOPS[(LOOPS.indexOf(m) + 1) % LOOPS.length];

// 没有朗读版的课：有拼好的一段（seq）就放它；发音篇的电脑读音本来就在同一个声音文件里，一课的词挨着，当成一段录音来放
export function voicedTrack(all) {
  const drills = (all || []).some((d) => d.seq?.f) ? all.filter((d) => d.seq?.f).map((d) => ({ ...d, ...d.seq, by: "tts", zs: null, ze: null, forms: null })) : all;
  const said = (drills || []).filter((d) => d.by === "tts" && d.f && num(d.js) && num(d.je)), path = said[0]?.f, mine = said.filter((d) => d.f === path);
  return { path, drills: mine.map((d) => ({ ...d, ok: true, reps: null })), duration: Math.max(0, ...mine.map((d) => d.je)) + 1.2 };
}

export const WHATS = { text: "课文", words: "单词", examples: "例句" };
// lessons：[{ lesson, drills, path, duration, title, unitId }]，按学习顺序。没有可放句子的课不进队列
export function buildQueue(lessons, what) {
  const out = [];
  for (const x of lessons || []) {
    if (!x.path) continue;
    const t = buildTrack(x.drills, { what, kind: x.lesson.kind, duration: x.duration });
    if (t.slots.length) out.push({ lesson: x.lesson.id, unitId: x.unitId, title: x.title, path: x.path, duration: x.duration, what, ...t });
  }
  return out;
}
