// 进阶测验和错题本的算法（纯函数）
import { plain } from "./content.js";
import { stamp } from "./merge.js";

const toks = (r) => (Array.isArray(r) ? r : [r ?? ""]);
export const kanaOf = (rich) => toks(rich).map((t) => (typeof t === "string" ? t : t[1])).join("");
// 比对时不管标点、空格、片假名平假名、全角半角
export const norm = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[^\p{L}\p{N}ー]/gu, "");
// 和答案一字不差：不用问 AI
export function exact(it, text) {
  if (it.t === "listen" || it.t === "qa") return false;
  const a = it.t === "fill" ? it.answer : it.ja, me = norm(text);
  return !!me && [plain(a), kanaOf(a), ...(it.accept || [])].some((x) => norm(x) === me);
}
const BLANK = /[（(][\s　_＿]*[）)]/;
export function splitBlank(q) { // 空的前面、后面
  const list = toks(q), i = list.findIndex((t) => typeof t === "string" && BLANK.test(t));
  if (i < 0) return [list, []];
  const m = list[i].match(BLANK), keep = (t) => t !== "";
  return [[...list.slice(0, i), list[i].slice(0, m.index)].filter(keep), [list[i].slice(m.index + m[0].length), ...list.slice(i + 1)].filter(keep)];
}
export const isRight = (res) => res?.l === "good" || res?.l === "ok";
export const nextOf = (n, res) => { for (let i = 0; i < n; i++) if (!res?.[i]) return i; return -1; };
export const scoreOf = (res) => Object.values(res || {}).filter(isRight).length;

// 错题本里的一条。做错：记进来或者多记一次；做对：本来就在错题本里的才算“已掌握”
export function wrongAfter(old, { item, f, from, res }, now = Date.now()) {
  if (isRight(res)) return old?.item && !old.ok ? { ...old, ok: 1, at: stamp(old.at, now) } : null;
  const base = old?.item ? old : { item, f, from, bad: 0 };
  return { ...base, bad: (base.bad || 0) + 1, ok: 0, a: res.a ?? "", at: stamp(old?.at, now) };
}
export const wrongList = (wrong, ok = 0) => Object.entries(wrong || {}).filter(([, w]) => w?.item && !!w.ok === !!ok).sort((a, b) => b[1].at - a[1].at).map(([k, w]) => ({ k, ...w }));

// 问过一次“出好了没有”以后页面怎么办。was 上一次的回答，now 这一次的，shown 进度那行字已经在屏幕上
// "text" 只换那行字；"draw" 重画；"" 什么都不做。重画会再问一次，所以没有变化时绝不能说 draw，不然没完没了
export const afterAsk = (was, now, make, shown) => (was?.making && now.making && shown ? "text" : was?.making || make ? "draw" : "");
