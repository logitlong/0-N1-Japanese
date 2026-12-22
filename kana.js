// 发音篇：假名表、易混假名、对照表的画法，和听音选假名的小练习。没有依赖。
// 画：kanaHTML / alikeHTML / table2HTML（返回字符串）；接事件：kanaBind(root, { play, hydrate })
// 练：kanaDrill({ cells, el, play, pool })。play(cell) 里只用 cell.id，声音在 audio/kana/<id>.m4a。

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const svg = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  sound: svg('<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  x: svg('<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>'),
};

const kata = (s) => String(s).replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
const safeImg = (p) => (typeof p === "string" && /^data\/[\w./-]+$/.test(p) && !p.includes("..") ? p : "");
const imgHTML = (p, alt) => (safeImg(p) ? `<figure class="kn-stroke"><img data-img="${esc(p)}" alt="${esc(alt)}"></figure>` : "");

// ---------- 画 ----------
export function kanaHTML(block) {
  const cols = Math.min(5, Math.max(1, Number(block?.cols) || 5));
  const cells = (block?.cells || []).map((c) => {
    if (!c) return `<span class="kn-void" aria-hidden="true"></span>`;
    return `<button type="button" class="kn-cell" data-kana-cell data-id="${esc(c.id)}" data-h="${esc(c.h)}" data-k="${esc(c.k)}" data-r="${esc(c.r)}" data-alt="${esc(c.alt || "")}" data-from="${esc((c.from || []).join(","))}" data-src="${esc((c.img || []).join("|"))}" aria-pressed="false" aria-label="${esc(`${c.h} ${c.k} ${c.r}`)}">
<span class="kn-top"><span class="kn-h" lang="ja">${esc(c.h)}</span><span class="kn-k" lang="ja">${esc(c.k)}</span></span><span class="kn-r">${esc(c.r)}</span></button>`;
  }).join("");
  return `<section class="kn" data-kana>${block?.name ? `<h4 class="kn-name">${esc(block.name)}</h4>` : ""}<div class="kn-grid cols${cols}">${cells}</div><div class="kn-detail" aria-live="polite" hidden></div></section>`;
}

// 点了一个格子以后，表下面显示的内容
export function detailHTML(c) {
  const kana = [c.h, c.k], from = c.from || [], img = c.img || [];
  const side = (i) => `<div class="kn-side"><p class="kn-big" lang="ja">${esc(kana[i])}</p><p class="kn-from">${from[i] ? `<span lang="ja">${esc(from[i])}</span> → <span lang="ja">${esc(kana[i])}</span>` : i ? "片假名" : "平假名"}</p>${imgHTML(img[i], `${kana[i]} 的写法`)}</div>`;
  return `<div class="kn-dhead"><button type="button" class="kn-btn" data-kana-say data-id="${esc(c.id)}">${ICON.sound}<span>再听一次</span></button><span class="kn-roma">${esc(c.r)}${c.alt ? `（也写作 ${esc(c.alt)}）` : ""}</span></div><div class="kn-sides">${side(0)}${side(1)}</div>`;
}

export function alikeHTML(block) {
  const items = (block?.items || []).map((x) => {
    const k = x.h ?? x.k;
    return `<li><button type="button" class="kn-like" data-kana-say data-id="${esc(x.id || x.r)}" aria-label="听 ${esc(k)}"><span class="kn-h" lang="ja">${esc(k)}</span><span class="kn-r">${esc(x.r)}</span></button>${imgHTML(x.img, `${k} 的写法`)}</li>`;
  }).join("");
  return `<section class="kn-alike" data-kana><h4 class="kn-name">容易混淆</h4><ul>${items}</ul></section>`;
}

export function table2HTML(block) {
  const head = (block?.head || []).map((x) => `<th scope="col">${esc(x)}</th>`).join("");
  const rows = (block?.rows || []).map(([a, b]) => `<tr><th scope="row" lang="ja">${esc(a)}</th><td>${esc(b)}</td></tr>`).join("");
  return `<table class="kn-table">${block?.name ? `<caption>${esc(block.name)}</caption>` : ""}<thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

// 假名表、易混块上的点击。hydrate(元素) 负责把 img[data-img] 装上图。返回解除函数
export function kanaBind(root, { play, hydrate = (el) => el.querySelectorAll("img[data-img]").forEach((i) => { i.src = i.dataset.img; }) }) {
  const onClick = (e) => {
    const cell = e.target.closest?.("[data-kana-cell]");
    if (cell) {
      const d = cell.dataset, c = { id: d.id, h: d.h, k: d.k, r: d.r, alt: d.alt, from: d.from ? d.from.split(",") : [], img: d.src ? d.src.split("|") : [] };
      const box = cell.closest("[data-kana]"), detail = box.querySelector(".kn-detail");
      root.querySelectorAll("[data-kana-cell]").forEach((b) => b.setAttribute("aria-pressed", String(b === cell)));
      root.querySelectorAll(".kn-detail").forEach((x) => { x.hidden = x !== detail; });
      detail.innerHTML = detailHTML(c);
      hydrate(detail);
      play(c);
      return;
    }
    const say = e.target.closest?.("[data-kana-say]");
    if (say) play({ id: say.dataset.id });
  };
  root.addEventListener("click", onClick);
  return () => root.removeEventListener("click", onClick);
}

// ---------- 出题 ----------
export const MODES = [["hear", "听声音选假名"], ["romaji", "看假名选罗马字"], ["pair", "平假名配片假名"]];
// 念起来一样的不能同时当选项（じ和ぢ、ず和づ、お和を……）
const SAME = { di: "ji", du: "zu", dya: "ja", dyu: "ju", dyo: "jo", wo: "o" };
const sound = (c) => SAME[c.id] || c.id;
const BASE = "あa いi うu えe おo かka きki くku けke こko さsa しshi すsu せse そso たta ちchi つtsu てte とto なna にni ぬnu ねne のno はha ひhi ふfu へhe ほho まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa をwo んnn".split(" ")
  .map((s) => { const h = s[0], r = s.slice(1); return { h, k: kata(h), r, id: r }; });

// 一课（或几课）的 blocks → 练习用的假名：记住在哪一行、和谁容易混
export function cellsOf(blocks) {
  const out = new Map();
  for (const b of blocks || []) if (b?.t === "kana") for (const c of b.cells) if (c && !out.has(c.id)) out.set(c.id, { ...c, row: b.name, near: [] });
  for (const b of blocks || []) {
    if (b?.t !== "alike") continue;
    for (const x of b.items) {
      const c = out.get(x.id);
      if (c) c.near.push(...b.items.map((y) => y.id).filter((id) => id !== x.id && !c.near.includes(id)));
    }
  }
  return [...out.values()];
}

export function shuffle(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const face = (c, mode) => (mode === "romaji" ? c.r : mode === "pair" ? c.k : c.h);

// 四个选项：先拿容易混的，再拿同一行的，再拿别的，不够才用五十音图里的
export function optionsFor(answer, mode, pool, rand = Math.random) {
  const picked = [answer], sounds = new Set([sound(answer)]), faces = new Set([face(answer, mode)]);
  const near = new Set(answer.near || []);
  const all = [...pool, ...BASE.filter((b) => near.has(b.id))];
  const tiers = [all.filter((c) => near.has(c.id)), pool.filter((c) => answer.row && c.row === answer.row), pool, BASE];
  for (const tier of tiers) {
    for (const c of shuffle(tier, rand)) {
      if (picked.length === 4) break;
      if (sounds.has(sound(c)) || faces.has(face(c, mode))) continue;
      picked.push(c); sounds.add(sound(c)); faces.add(face(c, mode));
    }
  }
  return shuffle(picked, rand);
}

// 一轮的题。only：只练这几个（错的），每个一题
export function makeRound({ cells, pool = cells, mode = "hear", count = 10, only = null, rand = Math.random }) {
  const list = only ? cells.filter((c) => only.includes(c.id)) : cells;
  if (!list.length) return [];
  const want = only ? list.length : count, queue = [];
  while (queue.length < want) {
    const next = shuffle(list, rand);
    if (next.length > 1 && next[0] === queue.at(-1)) next.push(next.shift());
    queue.push(...next);
  }
  return queue.slice(0, want).map((answer) => ({ answer, options: optionsFor(answer, mode, pool, rand) }));
}

// ---------- 小练习 ----------
export function kanaDrill({ cells, el, play, pool = cells, onEnd = null }) { // onEnd({ right, n })：做完一整轮（只练错的不算）
  let mode = "hear", qs = [], i = 0, pick = null, wrong = [], view = "menu", whole = true;
  const btn = (act, label, cls = "") => `<button type="button" class="kn-btn ${cls}" data-kq="${act}">${label}</button>`;

  function draw() {
    if (view === "menu") {
      el.innerHTML = `<div class="kq"><p class="kq-title">小练习</p><p class="kq-sub">每轮 10 题，选一种</p><div class="kq-modes">${MODES.map(([m, n]) => btn(`mode-${m}`, n)).join("")}</div></div>`;
    } else if (view === "end") {
      const bad = cells.filter((c) => wrong.includes(c.id));
      el.innerHTML = `<div class="kq"><p class="kq-title">做完了：${qs.length} 题对了 ${qs.filter((q) => q.right).length} 题</p>${bad.length ? `<p class="kq-sub">错过的（点一下再听）</p><ul class="kq-bad">${bad.map((c) => `<li><button type="button" class="kn-like" data-kq="say" data-id="${esc(c.id)}"><span class="kn-h" lang="ja">${esc(c.h)} ${esc(c.k)}</span><span class="kn-r">${esc(c.r)}</span></button></li>`).join("")}</ul>` : `<p class="kq-sub">全对</p>`}<div class="kq-actions">${bad.length ? btn("wrong", "只练错的", "primary") : ""}${btn("again", "再来一轮")}${btn("menu", "换一种练法")}</div></div>`;
    } else {
      const { answer: a, options } = qs[i], done = pick !== null, right = done && options[pick] === a;
      const ask = mode === "hear" ? `<button type="button" class="kn-btn kq-listen" data-kq="replay" aria-label="再听一次">${ICON.sound}<span>再听一次</span></button>` : `<p class="kq-q" lang="ja">${esc(a.h)}</p>`;
      el.innerHTML = `<div class="kq"><div class="kq-head"><span>第 ${i + 1} / ${qs.length} 题</span>${btn("menu", "退出", "quiet")}</div>${ask}<div class="kq-opts">${options.map((c, n) => {
        const cls = !done ? "" : c === a ? "ok" : n === pick ? "bad" : "";
        return `<button type="button" class="kq-opt ${cls}" data-kq="pick" data-n="${n}" ${done ? "disabled" : ""}><span class="kq-num">${n + 1}</span><span class="kq-face" ${mode === "romaji" ? "" : 'lang="ja"'}>${esc(face(c, mode))}</span><span class="kq-mark">${cls === "ok" ? ICON.check : cls === "bad" ? ICON.x : ""}</span></button>`;
      }).join("")}</div><div class="kq-result" aria-live="polite">${done ? `<p class="${right ? "kq-ok" : "kq-no"}">${right ? "答对了" : "答错了"}　正确答案：<span lang="ja">${esc(a.h)} / ${esc(a.k)}</span>　${esc(a.r)}</p>${btn("next", i + 1 < qs.length ? "下一题" : "看结果", "primary")}` : ""}</div></div>`;
    }
  }

  function start(only = null) {
    qs = makeRound({ cells, pool, mode, only });
    if (!qs.length) return;
    whole = !only;
    i = 0; pick = null; wrong = []; view = "q"; draw(); auto();
  }
  const auto = () => { if (mode === "hear" && view === "q") play(qs[i].answer); };
  function answer(n) {
    if (view !== "q" || pick !== null || !qs[i].options[n]) return;
    const q = qs[i];
    pick = n; q.right = q.options[n] === q.answer;
    if (!q.right && !wrong.includes(q.answer.id)) wrong.push(q.answer.id);
    draw();
    if (mode !== "hear") play(q.answer);
  }
  function next() {
    if (view !== "q" || pick === null) return;
    pick = null;
    if (i + 1 < qs.length) { i++; draw(); auto(); } else { view = "end"; draw(); if (whole) onEnd?.({ right: qs.filter((q) => q.right).length, n: qs.length }); }
  }

  const onClick = (e) => {
    const b = e.target.closest?.("[data-kq]");
    if (!b) return;
    const act = b.dataset.kq;
    if (act.startsWith("mode-")) { mode = act.slice(5); start(); }
    else if (act === "pick") answer(Number(b.dataset.n));
    else if (act === "next") next();
    else if (act === "replay") play(qs[i].answer);
    else if (act === "say") play({ id: b.dataset.id });
    else if (act === "again") start();
    else if (act === "wrong") start([...wrong]);
    else if (act === "menu") { view = "menu"; qs = []; draw(); }
  };

  // 在捕获阶段接按键：空格不能同时去开关底部的播放器
  const onKey = (e) => {
    if (!el.isConnected) return destroy();
    if (view !== "q" || e.metaKey || e.ctrlKey || e.altKey || !el.getClientRects().length || document.querySelector("dialog[open]")) return;
    if (e.target.closest?.("input, select, textarea")) return;
    const go = e.code === "Space" || e.key === "Enter";
    if (go && e.target.closest?.("button, a, summary, [role=button]")) return; // 焦点在按钮上，归那个按钮
    const n = "1234".indexOf(e.key);
    if (!go && (n < 0 || e.key.length !== 1)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    if (!go) answer(n);
    else if (pick !== null) next();
    else if (mode === "hear") play(qs[i].answer);
  };

  function destroy() {
    el.removeEventListener("click", onClick);
    globalThis.removeEventListener?.("keydown", onKey, true);
  }
  el.addEventListener("click", onClick);
  globalThis.addEventListener?.("keydown", onKey, true);
  draw();
  return { destroy };
}
