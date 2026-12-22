// 笔记的导图：和大纲同一棵树，用 SVG 画。页面的 CSP 不许内联样式，位置和大小都写成 SVG 属性
import { isOpen, visibleNodes, setLevels, layout, bounds, fitView, homeView, neighbor, clampZoom, ZOOM } from "./mindmap-core.js";
import { richHTML, mixHTML } from "./rich.js";
import { I } from "./icons.js";

const START = 2; // 打开时展开几层
const memory = new Map(); // 篇或级 id → { fold, level, sel, t }
const icon = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const HOME = icon('<circle cx="12" cy="12" r="3.2"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>');
const FOLD = icon('<path d="M4 6h16M8 12h12M12 18h8M4 11l2.5 2L4 15"/>');

const KEYS = [
  ["先点一个节点选中", [["← → ↑ ↓", "在节点之间移动（→ 遇到折着的先展开）"], [".", "展开 / 折叠这一支"], ["1 – 9", "只显示 N 层（选中时从这一支算）"], ["Enter", "进入这一篇 / 听原声"], ["P", "练这一枝"], ["Esc", "取消选中"]]],
  ["整张图", [["0", "归位（也可以双击空白处）"], ["⌘ 0", "归位"], ["⌘ ⇧ 0", "缩放到选中的一支"], ["⌘ ＝ / －", "放大 / 缩小"], ["F", "放大到整个页面 / 还原"]]],
  ["换一篇", [["[ / ]", "上一篇 / 下一篇"], ["?", "打开 / 关掉这张表"]]],
];
const LEGEND = [["st-yes", "认识"], ["st-no", "不认识"], ["st-new", "没学过"]];

// o：{ id, root, title, focus, cards(), sayHTML(n), play(n), open(id), practice(n), prev(), next(), busy() }
export function mountMindmap(host, o) {
  const mem = memory.get(o.id) || memory.set(o.id, { fold: {}, level: START, sel: null, t: null }).get(o.id);
  host.innerHTML = `<div class="mm">
    <svg class="mm-svg" role="group" aria-label="导图"><g class="mm-world"><g class="mm-edges"></g><g class="mm-nodes"></g></g></svg>
    <div class="mm-measure" aria-hidden="true"></div>
    <div class="mm-tools">
      <button class="btn" data-mm="home" title="归位（0）">${HOME}归位</button>
      <button class="btn" data-mm="reset" title="回到最初展开的层级">${FOLD}收起</button>
      <button class="btn" data-mm="big" title="放大到整个页面（F）" aria-pressed="false">${I.full}<span>放大</span></button>
      <button class="btn" data-mm="keys" title="快捷键（?）" aria-label="快捷键">?</button></div>
    <div class="mm-keys" hidden><div class="mm-kh"><b>导图快捷键</b><button class="btn quiet" data-mm="keys" aria-label="关掉">${I.x}</button></div>
      ${KEYS.map(([t, ks]) => `<div><p class="eyebrow">${t}</p><ul class="keys">${ks.map(([k, d]) => `<li><span>${d}</span><kbd>${k}</kbd></li>`).join("")}</ul></div>`).join("")}</div>
    ${o.root.kids.some(function has(n) { return n.k || n.kids.some(has); }) ? `<ul class="mm-legend">${LEGEND.map(([k, t]) => `<li><i class="${k}"></i>${t}</li>`).join("")}</ul>` : ""}
  </div>`;
  const q = (s) => host.querySelector(s);
  const box = q(".mm"), svg = q(".mm-svg"), world = q(".mm-world"), edges = q(".mm-edges"), layer = q(".mm-nodes"), measure = q(".mm-measure"), help = q(".mm-keys");

  // 每个节点的上层、层数、第一层分支，和节点编号
  const up = new Map(), deep = new Map(), branch = new Map(), byId = new Map();
  const walk = (n, d, p, b) => { byId.set(n.id, n); deep.set(n, d); branch.set(n, b); if (p) up.set(n, p); n.kids.forEach((c, i) => walk(c, d + 1, n, d ? b : i % 3)); };
  walk(o.root, 0, null, 0);

  const contentHTML = (n) => {
    if (n === o.root) return `<div class="mm-t">${o.title}</div>`;
    const main = n.ja ? `<span lang="ja">${richHTML(n.ja)}</span>` : n.text ? mixHTML(n.text) : mixHTML(n.label);
    return `<div class="mm-t">${n.lb ? `<span class="n-lb">${mixHTML(n.lb)}</span> ` : ""}${n.link ? `<a href="#notes/${encodeURIComponent(n.link)}">${main}</a>` : main}${n.kana ? `<span class="n-kana" lang="ja">${mixHTML(n.kana)}</span>` : ""}${n.check ? ` <span class="tag">待核对</span>` : ""}${n.zh ? `<span class="mm-zh">${mixHTML(n.zh)}</span>` : ""}</div>${o.sayHTML(n)}`;
  };
  const kindOf = (n) => `mm-n ${n === o.root ? "root" : `b${branch.get(n)}`} ${n.sec ? "sec" : ""} ${n.k ? "card" : ""}`;

  const NS = "http://www.w3.org/2000/svg";
  const sizes = new Map(), els = new Map();
  function measureAll(list) {
    const todo = list.filter((n) => !sizes.has(n));
    if (!todo.length) return;
    measure.innerHTML = todo.map((n) => `<div class="${kindOf(n)}"><div class="mm-c">${contentHTML(n)}</div></div>`).join("");
    todo.forEach((n, i) => {
      const r = measure.children[i].firstChild.getBoundingClientRect();
      sizes.set(n, { w: Math.ceil(r.width) + 1, h: Math.ceil(r.height) });
    });
    measure.innerHTML = "";
  }
  function nodeEl(n) {
    let g = els.get(n);
    if (g) return g;
    const { w, h } = sizes.get(n);
    g = document.createElementNS(NS, "g");
    g.dataset.id = n.id;
    g.innerHTML = `<rect class="mm-bg" width="${w}" height="${h}" rx="10"/><foreignObject width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml" class="mm-c">${contentHTML(n)}</div></foreignObject>`
      + (n.k ? `<circle class="mm-st" cx="0" cy="${h / 2}" r="4.5"/>` : "")
      + (n.kids.length ? `<g class="mm-tg" transform="translate(${w} ${h / 2})" role="button" aria-label="展开或收起"><circle class="hit" r="15"/><circle class="dot"/><text dy=".35em">${n.kids.length}</text></g>` : "");
    els.set(n, g);
    return g;
  }

  let view, pos, sel = byId.get(mem.sel) || null, t = mem.t || { x: 0, y: 0, k: 1 }, placed = !!mem.t;
  const size = () => ({ W: svg.clientWidth || box.clientWidth, H: svg.clientHeight || box.clientHeight });
  const apply = () => { world.setAttribute("transform", `translate(${t.x} ${t.y}) scale(${t.k})`); mem.t = t; };

  function paintNode(n) {
    const g = nodeEl(n), r = pos.get(n), open = isOpen(n, deep.get(n), mem.fold, mem.level);
    g.setAttribute("class", `${kindOf(n)}${n === sel ? " sel" : ""}${open ? " open" : ""}`);
    g.setAttribute("transform", `translate(${r.x} ${r.y})`);
    if (n.k) { const c = o.cards()[n.k]?.r; g.querySelector(".mm-st").setAttribute("class", `mm-st ${c === 1 ? "st-yes" : c === 0 ? "st-no" : "st-new"}`); }
    if (n.kids.length) g.querySelector(".mm-tg .dot").setAttribute("r", open ? 4.5 : 9.5);
    return g;
  }
  // anchor：这个节点在屏幕上的位置不动
  function draw(anchor) {
    const was = anchor && pos?.get(anchor);
    view = visibleNodes(o.root, mem.fold, mem.level);
    measureAll(view.list);
    pos = layout(o.root, view, (n) => sizes.get(n));
    if (sel && !pos.has(sel)) { let n = sel; while (n && !pos.has(n)) n = up.get(n); pick(n); }
    layer.replaceChildren(...view.list.map(paintNode));
    const line = (a, b, k) => {
      const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, m = (x1 + x2) / 2;
      return `<path class="b${k}" d="M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}"/>`;
    };
    edges.innerHTML = [...pos.boxes].map(([n, r]) => `<rect class="mm-box" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="16"/>${line(pos.get(n), r, branch.get(n))}`).join("")
      + view.list.slice(1).filter((n) => !pos.boxes.has(view.parent.get(n))).map((n) => line(pos.get(view.parent.get(n)), pos.get(n), branch.get(n))).join("");
    if (was) { const now = pos.get(anchor); t = { k: t.k, x: t.x + (was.x - now.x) * t.k, y: t.y + (was.y - now.y) * t.k }; }
    apply();
  }
  function pick(n) {
    els.get(sel)?.classList.remove("sel");
    sel = n || null; mem.sel = sel?.id || null;
    els.get(sel)?.classList.add("sel");
  }
  // 选中的节点跑出屏幕时，挪回来
  function reveal(n) {
    const r = pos.get(n), { W, H } = size();
    if (!r || !W) return;
    const shift = (from, len, lo, hi) => (len > hi - lo || from < lo ? lo - from : from + len > hi ? hi - from - len : 0);
    t = { k: t.k, x: t.x + shift(r.x * t.k + t.x, r.w * t.k, 28, W - 28), y: t.y + shift(r.y * t.k + t.y, r.h * t.k, 60, H - 36) };
    apply();
  }
  let wide = 0; // 上次归位时的宽度：手机横过来、窗口变了很多，就再归位一次
  function home() {
    const { W, H } = size();
    if (!W || !H) return;
    t = homeView(bounds(pos.values()), pos.get(o.root), W, H); placed = true; wide = W; apply();
  }
  function zoom(factor, cx, cy) {
    const { W, H } = size(), x = cx ?? W / 2, y = cy ?? H / 2, k = clampZoom(t.k * factor), f = k / t.k;
    t = { k, x: x - (x - t.x) * f, y: y - (y - t.y) * f }; apply();
  }
  const branchNodes = (n, out = []) => { out.push(n); if (isOpen(n, deep.get(n), mem.fold, mem.level)) n.kids.forEach((c) => branchNodes(c, out)); return out; };
  function zoomToBranch() {
    const { W, H } = size();
    t = fitView(bounds(branchNodes(sel).map((n) => pos.get(n))), W, H); apply();
  }
  function toggle(n, open) {
    if (!n?.kids.length) return;
    mem.fold[n.id] = open ?? !isOpen(n, deep.get(n), mem.fold, mem.level);
    draw(n);
  }
  // 打开时先展开两层；放不下就把最长的几支折起来，看得清楚最要紧
  function begin() {
    mem.fold = {}; mem.level = START; draw();
    const { H } = size(), over = () => H && bounds(pos.values()).h * ZOOM.read > H - 50;
    if (over() && o.root.kids.length > 6) { mem.level = 1; return draw(); }
    while (over()) {
      const tall = o.root.kids.filter((n) => isOpen(n, 1, mem.fold, mem.level)).map((n) => ({ n, h: bounds(branchNodes(n).map((x) => pos.get(x))).h })).sort((a, b) => b.h - a.h)[0];
      if (!tall) break;
      mem.fold[tall.n.id] = false; draw();
    }
  }
  function reset() { pick(null); begin(); home(); }
  function levels(n) {
    setLevels(sel || o.root, n, mem.fold);
    draw(sel);
    if (!sel) return home();
    zoomToBranch();
  }
  function setBig(on) {
    box.classList.toggle("big", on);
    const b = q('[data-mm="big"]');
    b.setAttribute("aria-pressed", String(on));
    b.innerHTML = `${on ? I.exitFull : I.full}<span>${on ? "还原" : "放大"}</span>`;
    home();
  }
  const big = () => box.classList.contains("big");
  const practice = (n) => { if (big()) setBig(false); o.practice(n); };

  // ---------- 鼠标、触控板、手指 ----------
  const at = (e) => { const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const fingers = new Map();
  let moved = false, start = null;
  svg.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    if (e.isPrimary) fingers.clear();
    if (!fingers.size) { moved = false; start = at(e); }
    fingers.set(e.pointerId, at(e));
  });
  svg.addEventListener("pointermove", (e) => {
    const old = fingers.get(e.pointerId);
    if (!old) return;
    const p = at(e);
    if (!moved && fingers.size < 2 && Math.hypot(p.x - start.x, p.y - start.y) < 5) return;
    if (!moved) { moved = true; box.classList.add("drag"); }
    if (!svg.hasPointerCapture(e.pointerId)) try { svg.setPointerCapture(e.pointerId); } catch {}
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, p);
    if (!other) { t = { k: t.k, x: t.x + p.x - old.x, y: t.y + p.y - old.y }; return apply(); }
    // 两指：跟着中点走，按间距缩放
    const mid = (a) => ({ x: (a.x + other.x) / 2, y: (a.y + other.y) / 2 }), from = mid(old), to = mid(p);
    t = { k: t.k, x: t.x + to.x - from.x, y: t.y + to.y - from.y };
    zoom(Math.hypot(p.x - other.x, p.y - other.y) / (Math.hypot(old.x - other.x, old.y - other.y) || 1), to.x, to.y);
  });
  const lift = (e) => { fingers.delete(e.pointerId); if (!fingers.size) box.classList.remove("drag"); };
  svg.addEventListener("pointerup", lift);
  svg.addEventListener("pointercancel", lift);
  svg.addEventListener("click", (e) => {
    if (moved && e.detail) { e.preventDefault(); e.stopPropagation(); return; } // 拖完松手不算点
    const g = e.target.closest(".mm-n"), n = g && byId.get(g.dataset.id);
    if (!n) return pick(null);
    if (e.target.closest(".mm-tg")) { pick(n); return toggle(n); }
    if (!e.target.closest("a, [data-say]")) pick(n);
  });
  svg.addEventListener("dblclick", (e) => { if (!e.target.closest(".mm-n")) home(); });
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : 1, dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (e.ctrlKey || e.metaKey) { const p = at(e); return zoom(Math.exp(-Math.max(-30, Math.min(30, dy)) * 0.01), p.x, p.y); }
    t = { k: t.k, x: t.x - dx, y: t.y - dy }; apply();
  }, { passive: false });
  // Mac 上的 Safari 捏合不发滚轮事件
  let pinch = 1;
  svg.addEventListener("gesturestart", (e) => { e.preventDefault(); pinch = 1; });
  svg.addEventListener("gesturechange", (e) => { e.preventDefault(); if (fingers.size) return; const p = at(e); zoom(e.scale / pinch, p.x, p.y); pinch = e.scale; });

  const tools = { home, reset, big: () => setBig(!big()), keys: () => { help.hidden = !help.hidden; } };
  box.addEventListener("click", (e) => { const b = e.target.closest("[data-mm]"); if (b) tools[b.dataset.mm](); });

  // ---------- 按键 ----------
  // 处理了就返回 true。不带 ⌘ 的键由 notes.js 的 onKey 转过来
  function key(e) {
    const k = e.key, take = () => { e.preventDefault(); return true; };
    if (k === "?" || k === "？" || (e.shiftKey && e.code === "Slash")) { tools.keys(); return take(); }
    if (k === "Escape") {
      if (!help.hidden) { help.hidden = true; return take(); }
      if (sel) { pick(null); return take(); }
      if (big()) { setBig(false); return take(); }
      return false;
    }
    if (k === "f" || k === "F") { setBig(!big()); return take(); }
    if (k === "[" || k === "【") { o.prev(); return take(); }
    if (k === "]" || k === "】") { o.next(); return take(); }
    if (k.startsWith("Arrow")) {
      if (!sel) { pick(o.root); reveal(sel); return take(); }
      if (k === "ArrowRight" && sel.kids.length && !isOpen(sel, deep.get(sel), mem.fold, mem.level)) {
        const n = sel; toggle(n, true); pick(n.kids[0]); reveal(sel); return take();
      }
      const next = neighbor(sel, k, view, pos);
      if (next) { pick(next); reveal(next); }
      return take();
    }
    if (k === "." || k === "。" || (e.code === "Period" && !e.shiftKey)) { toggle(sel); return take(); }
    const digit = !e.shiftKey && (/^(?:Digit|Numpad)([0-9])$/.exec(e.code)?.[1] ?? (/^[0-9]$/.test(k) ? k : null));
    if (digit === "0") { home(); return take(); }
    if (digit) { levels(Number(digit)); return take(); }
    if (k === "p" || k === "P") { practice(sel || o.root); return take(); }
    if (!sel) return false; // 没选中节点时，空格和回车不归导图
    if (k === "Enter") { if (sel.link) o.open(sel.link); else o.play(sel); return take(); }
    return false;
  }
  // 外壳不把带 ⌘ / Ctrl 的键交给 onKey，缩放的几个键自己接
  function modKey(e) {
    if (!box.isConnected) return destroy();
    if (!(e.metaKey || e.ctrlKey) || e.altKey || o.busy() || e.target.closest?.("input, select, textarea")) return;
    if (e.code === "Digit0") { e.preventDefault(); if (e.shiftKey && sel) zoomToBranch(); else home(); }
    else if (e.key === "=" || e.key === "+") { e.preventDefault(); zoom(1.25); }
    else if (e.key === "-") { e.preventDefault(); zoom(0.8); }
  }
  document.addEventListener("keydown", modKey);
  const watch = new ResizeObserver(() => { const w = svg.getBoundingClientRect().width; if (!placed && pos) { if (!o.focus) begin(); home(); } else if (pos && w && wide && Math.abs(w - wide) > wide * 0.2) home(); });
  function destroy() { document.removeEventListener("keydown", modKey); watch.disconnect(); }

  // 带着卡片来的：展开它的上层并选中
  if (o.focus) { for (let n = up.get(o.focus); n; n = up.get(n)) mem.fold[n.id] = true; sel = o.focus; mem.sel = sel.id; }
  if (placed || o.focus) draw(); else begin();
  if (!placed) home();
  if (o.focus) reveal(o.focus);
  watch.observe(svg);

  return { key, refresh: () => draw(sel), destroy };
}
