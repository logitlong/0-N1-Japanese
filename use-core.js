// 「用」和「今天这一集」的算法（纯函数）
import { plain } from "./content.js";
import { buildTrack } from "./lyric.js";

export const UNIT_PARTS = ["listen", "retell", "t0", "t1", "t2"];
// 听：两道题都答了算做完。说：交了、而且不是“再试一次”算做完；还没批的先算做完，批了再说
export const partDone = (r, part) => (part === "listen" ? !!r?.pick?.length && r.pick.every((x) => x != null) : !!r && r.level !== "bad");
export const useDone = (use, id, parts = UNIT_PARTS) => parts.filter((p) => partDone(use?.[`${id}/${p}`], p)).length;
export const waitingOf = (use) => Object.entries(use || {}).filter(([, r]) => r?.text && !r.fb).map(([k]) => k); // 交了还没批的

// 语法点的名字前面有中文说明（“作为　～として”），只要日语那一截
export function gramName(s) {
  const name = String(s || "").trim();
  if (!/[ぁ-ゖァ-ヺ]/.test(name)) return name;
  return name.replace(/^[^～〜—ぁ-ゖァ-ヺ]*[\s　]+(?=.*[ぁ-ゖァ-ヺ])/, "").replace(/。$/, "");
}
export const shortName = (x) => (x.t === "gram" ? gramName(x.ja).replace(/[(（][^)）]*[)）]/g, "") : x.ja); // 小标签上用
export const gramZh = (x) => { const name = gramName(x.ja), head = String(x.ja).slice(0, String(x.ja).indexOf(name)).trim(); return head || x.zh.match(/意思[：:]\s*([^；。(（]+)/)?.[1]?.trim() || "语法"; };
// 在一句话里要找的几截文字：语法点拆成假名段，单词用原形
const pieces = (x) => (x.t === "gram" ? gramName(x.ja).split(/[～〜—\s　/／、。()（）]+/).filter((s) => s.length > 1 && /[ぁ-ゖァ-ヺ]/.test(s)) : [x.ja]);
const isKanji = (c) => /[一-龥々]/.test(c);
export function findIn(text, w) { // 活用以后词尾会变：从词干往两边能对上多少算多少
  const out = [], run = w.match(/[一-龥々]+/), stem = run ? run[0] : w.length > 3 ? w.slice(0, -1) : w, off = run ? run.index : 0;
  for (let i = text.indexOf(stem); i >= 0; i = text.indexOf(stem, i + stem.length)) {
    let a = i, b = i + stem.length;
    if (run && (isKanji(text[a - 1] || "") || isKanji(text[b] || "")) && stem.length === 1) continue; // “日”不要认到“今日”里去
    for (let k = 1; k <= off && text[i - k] === w[off - k]; k++) a = i - k;
    for (let k = off + stem.length; k < w.length && text[b] === w[k]; k++) b++;
    out.push([a, b]);
  }
  return out;
}
// 把一句话切成 [{ rich, hit }]：hit 是用到的那一条
export function splitUsed(rich, items) {
  const toks = (Array.isArray(rich) ? rich : [rich]), text = plain(toks), who = new Array(text.length).fill(null);
  for (const x of items) for (const p of pieces(x)) for (const [a, b] of findIn(text, p)) for (let i = a; i < b; i++) who[i] ??= x;
  const out = [];
  const add = (part, hit) => { const last = out.at(-1); if (last && last.hit === hit) last.rich.push(part); else out.push({ rich: [part], hit }); };
  let at = 0;
  for (const t of toks) {
    if (typeof t !== "string") { const n = t[0].length; add(t, who.slice(at, at + n).find(Boolean) || null); at += n; continue; }
    for (let i = 0; i < t.length;) { const hit = who[at + i]; let j = i + 1; while (j < t.length && who[at + j] === hit) j++; add(t.slice(i, j), hit); i = j; }
    at += t.length;
  }
  return out;
}
// 变成歌词页能放的一条
export function useTrack(doc, id) {
  const drills = doc.lines.map((l, i) => ({ id: `use/${id}/${i}`, type: "sent", ja: l.ja, zh: l.zh, js: l.s, je: l.e, who: doc.roles[l.who]?.name || "" }));
  return { useId: id, unitId: doc.unit || "", title: plain(doc.title), path: doc.audio.f, duration: doc.audio.sec, what: "use", ...buildTrack(drills, { duration: doc.audio.sec }) };
}
// 每天那一集：现在该显示什么
export function dailyView({ local, auto, state, last, today }) {
  if (last?.date === today) return "ready";
  if (local && state?.making) return "making";
  if (local && state?.error) return "error";
  if (local && state?.enough) return auto ? "making" : "offer";
  if (last) return "past";
  return local && state ? "early" : "none";
}
