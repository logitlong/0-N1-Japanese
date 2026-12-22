// 导图的纯计算：展开 / 折叠、排版、归位、方向键。节点就是 notes-core.js 的树（{ id, kids }）

export const isOpen = (n, depth, fold, level) => n.kids.length > 0 && (fold[n.id] ?? depth < level);

// 现在看得见的节点（先序），连同各自的上层和层数
export function visibleNodes(root, fold, level) {
  const list = [], parent = new Map(), depth = new Map();
  const walk = (n, d) => {
    list.push(n); depth.set(n, d);
    if (isOpen(n, d, fold, level)) for (const c of n.kids) { parent.set(c, n); walk(c, d + 1); }
  };
  walk(root, 0);
  return { list, parent, depth };
}

// 从 base 往下只显示 count 层；depth 是 base 自己的层数
export function setLevels(base, count, fold) {
  const walk = (n, d) => { if (n.kids.length) { fold[n.id] = d < count; n.kids.forEach((c) => walk(c, d + 1)); } };
  walk(base, 0);
  return fold;
}

// 从左到右排：每一枝独占一段高度，上层对着这一段的中间。size(n) → { w, h }
// 下一层太多（一篇几十个单词）就排成几列，外面画一个框，线只连到框上
export const MANY = 12, PAD = 14;
export function layout(root, view, size, gapX = 46, gapY = 10) {
  const { list, parent } = view, kids = new Map(), full = new Map(), cols = new Map(), pos = new Map(), boxes = new Map(), col = new Map();
  for (const n of list) { const p = parent.get(n); if (p) (kids.get(p) || kids.set(p, []).get(p)).push(n); }
  const high = (c) => c.reduce((a, x) => a + full.get(x).h, 0) + gapY * Math.max(0, c.length - 1);
  const wide = (c) => Math.max(0, ...c.map((x) => full.get(x).w));
  for (let i = list.length - 1; i >= 0; i--) { // 倒着走，下层先算好
    const n = list[i], c = kids.get(n) || [], { w, h } = size(n);
    if (!c.length) { full.set(n, { w, h }); continue; }
    const k = c.length > MANY ? Math.min(4, Math.ceil(c.length / MANY)) : 1, each = high(c) / k, parts = [[]];
    for (const x of c) { // 按高度分得差不多
      const now = parts.at(-1);
      if (now.length && parts.length < k && high(now) + full.get(x).h / 2 > each) parts.push([x]); else now.push(x);
    }
    const pad = k > 1 ? PAD : 0, cw = parts.map(wide), inner = { w: cw.reduce((a, x) => a + x, 0) + gapX / 2 * (parts.length - 1) + pad * 2, h: Math.max(...parts.map(high)) + pad * 2 };
    cols.set(n, { parts, cw, inner, pad });
    full.set(n, { w: w + gapX + inner.w, h: Math.max(h, inner.h) });
  }
  const place = (n, x, top) => {
    const { w, h } = size(n), H = full.get(n).h, g = cols.get(n);
    pos.set(n, { x, y: top + (H - h) / 2, w, h });
    if (!g) return;
    let cx = x + w + gapX;
    const y0 = top + (H - g.inner.h) / 2;
    if (g.pad) boxes.set(n, { x: cx, y: y0, ...g.inner });
    cx += g.pad;
    g.parts.forEach((part, i) => {
      let y = y0 + g.pad;
      for (const c of part) { place(c, cx, y); col.set(c, i); y += full.get(c).h + gapY; }
      cx += g.cw[i] + gapX / 2;
    });
  };
  place(root, 0, 0);
  pos.boxes = boxes; pos.col = col;
  return pos;
}

export function bounds(rects) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const r of rects) { x1 = Math.min(x1, r.x); y1 = Math.min(y1, r.y); x2 = Math.max(x2, r.x + r.w); y2 = Math.max(y2, r.y + r.h); }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export const ZOOM = { min: 0.15, max: 2.5, read: 0.6 };
export const clampZoom = (k) => Math.min(ZOOM.max, Math.max(ZOOM.min, k));
const centred = (b, W, H, k) => ({ k, x: (W - b.w * k) / 2 - b.x * k, y: (H - b.h * k) / 2 - b.y * k });
// 把一块放到屏幕中间
export function fitView(b, W, H, pad = 40, max = 2) {
  return centred(b, W, H, clampZoom(Math.min(max, (W - pad * 2) / (b.w || 1), (H - pad * 2) / (b.h || 1))));
}
// 归位：放得下就整张放中间（不放大过 1 倍）；缩到 0.6 还放不下，就从根节点对齐
export function homeView(b, root, W, H, pad = 24) {
  const want = Math.min(1, (W - pad * 2) / (b.w || 1), (H - pad * 2) / (b.h || 1));
  if (want >= ZOOM.read) return centred(b, W, H, want);
  const k = ZOOM.read;
  return { k, x: pad - root.x * k, y: H / 2 - (root.y + root.h / 2) * k };
}

// 方向键走到哪个节点。折着的节点按 → 要先展开，由调用方处理
export function neighbor(sel, key, view, pos) {
  const { list, parent } = view, up = parent.get(sel);
  // 排成几列时，左右先走到旁边那一列
  const beside = (d) => list.filter((n) => parent.get(n) === up && up && pos.col?.get(n) === pos.col?.get(sel) + d).sort((a, b) => Math.abs(pos.get(a).y - pos.get(sel).y) - Math.abs(pos.get(b).y - pos.get(sel).y))[0];
  if (key === "ArrowLeft") return beside(-1) || up || null;
  if (key === "ArrowRight") return list.find((n) => parent.get(n) === sel) || beside(1) || null;
  const dir = key === "ArrowUp" ? -1 : 1;
  if (up) {
    const sib = list.filter((n) => parent.get(n) === up), next = sib[sib.indexOf(sel) + dir];
    if (next) return next;
  }
  // 没有兄弟了：找那个方向上最近的
  const mid = (n) => { const r = pos.get(n); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
  const m = mid(sel);
  let best = null, bd = Infinity;
  for (const n of list) {
    if (n === sel) continue;
    const c = mid(n), dy = (c.y - m.y) * dir;
    if (dy <= 1) continue;
    const d = dy + Math.abs(c.x - m.x) * 2;
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}
