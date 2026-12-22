// 各页面共用的小工具：取元素、格式化、提示、点击登记
import { esc } from "./rich.js";
export { esc };

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const ls = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};
export const toast = (t) => { const el = $("#toast"); el.textContent = t; el.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 2600); };
export const clock = (s) => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`; };
export const mins = (s) => `${Math.max(1, Math.round((s || 0) / 60))} 分钟`;
export const hours = (s) => { const m = Math.round((s || 0) / 60); return m < 60 ? `${m} 分钟` : `${Math.floor(m / 60)} 小时${m % 60 ? ` ${m % 60} 分` : ""}`; };
export const mb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`);
export const reduced = () => document.documentElement.dataset.motion === "0" || matchMedia("(prefers-reduced-motion: reduce)").matches;
export const phone = () => matchMedia("(max-width: 699px)").matches;

// 设置（只存在这台设备上）：名字 → 能选的值，第一个是默认值
export const OPTIONS = {
  ui: ["m", "s", "l", "xl"], jp: ["m", "s", "l", "xl"], jf: ["mincho", "gothic", "kyokasho"], motion: ["1", "0"],
  kana: ["1", "0"], zh: ["1", "0"], pitch: ["1", "0"], mem: ["1", "0"], color: ["1", "0"],
  new: ["20", "10", "30", "50"], face: ["kanji", "kana", "zh"], order: ["book", "mix"], flipsay: ["1", "0"], zhsay: ["1", "0"],
  next: ["1", "0"], seek: ["5", "10", "15", "30"], gap: ["m", "s", "l"], goal: ["30", "15", "45", "60", "90"], epauto: ["1", "0"],
};
export const opt = (k) => { const v = ls.get(`n1jp.${k}`); return OPTIONS[k].includes(v) ? v : OPTIONS[k][0]; };
export const isOn = (k) => opt(k) === "1";
const LOOK = ["ui", "jp", "jf", "motion", "pitch", "mem", "color"]; // 写在 <html data-…> 上，由样式接手
export function applyLook() { for (const k of LOOK) { if (opt(k) === OPTIONS[k][0]) delete document.documentElement.dataset[k]; else document.documentElement.dataset[k] = opt(k); } }
export function setOpt(k, v) { ls.set(`n1jp.${k}`, v); if (LOOK.includes(k)) applyLook(); }
export function mix(list) { // 设置里选了“打乱”才打乱
  if (opt("order") !== "mix") return list;
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const prefs = {
  get newPerDay() { return Number(opt("new")); },
  get face() { return opt("face"); },
  get kana() { return isOn("kana"); },
  get zh() { return isOn("zh"); },
};

export const ACTS = {};  // data-act 名字 → 处理函数
export const PAGES = {}; // 路由 → 画页面
// 按键：最上层的界面先接
const keys = [];
export function onKey(fn, level = 0) { const x = { fn, level }; keys.push(x); keys.sort((a, b) => b.level - a.level); return () => { const i = keys.indexOf(x); if (i >= 0) keys.splice(i, 1); }; }
export const runKeys = (e) => keys.some((x) => x.fn(e) === true);

// 左右（或上下）滑动
export function swipe(el, { left, right, down }) {
  let x = 0, y = 0, on = false;
  el.addEventListener("touchstart", (e) => { on = e.touches.length === 1; x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (!on) return;
    const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6) (dx < 0 ? left : right)?.();
    else if (dy > 80 && dy > Math.abs(dx) * 1.6) down?.();
  }, { passive: true });
}

export const seg = (name, items, on, label) => `<div class="seg" role="group" aria-label="${esc(label)}">${items.map(([k, n, extra]) => `<button data-act="${name}" data-v="${esc(k)}" aria-pressed="${k === on}">${n}${extra ? `<small>${extra}</small>` : ""}</button>`).join("")}</div>`;

export function ring(done, total, label) {
  const r = 17, c = 2 * Math.PI * r, p = total ? Math.min(1, done / total) : 0;
  return `<span class="ring ${p >= 1 ? "full" : ""}" title="${esc(label)}"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="${r}" class="rb"/><circle cx="22" cy="22" r="${r}" class="rf" stroke-dasharray="${(p * c).toFixed(1)} ${c.toFixed(1)}" ${p ? "" : 'opacity="0"'}/></svg>
    <b>${p >= 1 ? I.check : `${Math.round(p * 100)}<i>%</i>`}</b><span class="sr">${esc(label)}</span></span>`;
}
import { I } from "./icons.js";
export { I };
