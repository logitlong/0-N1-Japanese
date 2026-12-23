// 0–N1 日语学习 · 外壳：导航、外观、路由、点击和按键
import * as store from "./store.js";
import * as pl from "./player.js";
import * as data from "./data.js";
import { syncMarks } from "./render.js";
import { $, $$, I, esc, ls, toast, ACTS, PAGES, runKeys, opt, applyLook } from "./ui.js";
import "./today.js";
import "./courses.js";
import { markTracks, followTrack, listenFoot, hydrate, refreshSteps, dropImages } from "./unit.js";
import "./words.js";
import "./gram.js";
import { syncUse, syncEpisodeCard } from "./use.js";
import "./quiz.js";
import "./notes.js";
import "./net.js";
import { redrawPractice } from "./practice.js";
import { redrawWalkPage } from "./review.js";
import { syncText } from "./record.js";
import { stopCards } from "./cards.js";
import { onPlayer, setOpen, restoreLyrics, lyricsOpen } from "./lyrics.js";

const LOCAL = store.LOCAL;
const main = $("#main");

// ---------- 外观、全屏 ----------
const THEMES = [["auto", "跟随系统", I.auto], ["light", "白天", I.sun], ["dark", "夜间", I.moon]];
const theme = () => (["light", "dark"].includes(ls.get("theme")) ? ls.get("theme") : "auto");
function setTheme(k) {
  if (k === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = k;
  ls.set("theme", k);
  const [, name, icon] = THEMES.find((x) => x[0] === k);
  $("#theme").innerHTML = icon; $("#theme").setAttribute("aria-label", `外观：${name}，点一下切换`); $("#theme").title = `外观：${name}`;
  $$("[data-theme-set]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.themeSet === k));
  $('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
}
$("#theme").onclick = () => { const k = THEMES[(THEMES.findIndex((x) => x[0] === theme()) + 1) % 3][0]; setTheme(k); toast(`外观：${THEMES.find((x) => x[0] === k)[1]}`); };
const fsIcon = () => { const on = !!document.fullscreenElement; $("#fs").innerHTML = on ? I.exitFull : I.full; $("#fs").setAttribute("aria-label", on ? "退出全屏" : "全屏"); };
$("#fs").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch((e) => toast(`没法全屏：${e.message}`));
document.addEventListener("fullscreenchange", fsIcon);
if (!document.fullscreenEnabled) $("#fs").hidden = true;
$("#gear").innerHTML = I.gear;
$("#map").innerHTML = `${I.map}<span>学习地图</span>`;
// 右上角选 AI：和别的板块同一份代码。线上版在电脑上连上了才有；没连上时换成一个能重试的按钮，手机上什么都不显示
let picker = null;
async function drawAI() {
  const { on, off, pc, base } = store.ai, el = $("#ai");
  $("#map").hidden = !on;
  $("#aioff").hidden = !(off && pc && store.ready());
  if (!on) { el.hidden = true; return; }
  await (picker ||= new Promise((ok) => { const s = document.createElement("script"); s.src = "jp-ai.js"; s.onload = () => { window.jpAi.mount(el, { base }); ok(); }; s.onerror = () => { picker = null; }; document.head.append(s); }));
  el.hidden = !store.ai.on;
}
$("#aioff").innerHTML = `${I.spark}<span>AI 没连上</span>`;
ACTS["ai-find"] = async () => {
  toast("正在连这台电脑上的 AI…");
  toast(await store.findAI([0, 1000]) ? "AI 连上了" : "没连上：这台电脑上的服务没开。从学习地图点进来会自动打开。");
};
store.ai.onChange = () => {
  drawAI();
  const typing = document.activeElement?.matches("input, select, textarea") && document.activeElement.value;
  if (store.ai.on && !typing && ["today", "review", "quiz", "redo", "wrong", "episode", "settings", "unit"].includes(route().tab) && !$(".loading", main) && !$(".flip", main)) render({ keep: true });
};
drawAI();
const TABS = [["today", "今天", I.home], ["courses", "课程", I.book], ["review", "复习", I.repeat], ["notes", "笔记", I.note], ["record", "记录", I.calendar]];
$("#nav").innerHTML = TABS.map(([k, name, icon]) => `<a href="#${k}" data-tab="${k}">${icon}<span>${name}</span></a>`).join("");

// ---------- 路由 ----------
let renderId = 0, lastPath = "";
const OLD = { level: "courses", practice: "review", me: "record" };
function route() {
  let parts = [];
  try { parts = location.hash.slice(1).split("/").map(decodeURIComponent); } catch {}
  let [tab = "today", a, b] = parts;
  tab = OLD[tab] || tab;
  return { tab: PAGES[tab] ? tab : "today", a, b };
}
function guard() {
  if (!store.ready()) return `<div class="empty"><h2>还差一步</h2><p>课程内容放在你自己的私人仓库里，填一次令牌就能读。</p><a class="btn primary" href="#settings">去填令牌</a></div>`;
  if (!data.catalog) return `<div class="empty"><p>${esc(store.catalogError || "还没有读到课程目录。")}</p><button class="btn primary" data-act="reload">再试一次</button></div>`;
  return "";
}
async function render({ keep } = {}) {
  const my = ++renderId, r = route(), path = `${r.tab}/${r.a || ""}/${r.b || ""}`, same = path === lastPath;
  const scroller = () => $(".scroll", main), y = scrollY, sy = scroller()?.scrollTop || 0;
  stopCards();
  const tab = { unit: "courses", episode: "today", run: "review", walk: "review", quiz: "review", wrong: "review", redo: "review", net: "notes" }[r.tab] || r.tab;
  $$("#nav a").forEach((a) => (a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  $("#gear").toggleAttribute("aria-current", r.tab === "settings");
  document.body.dataset.page = r.tab;
  lastPath = path;
  if (guard() && r.tab !== "settings") main.innerHTML = guard();
  else await PAGES[r.tab](r, () => my === renderId, main);
  if (my !== renderId) return;
  document.title = r.tab === "unit" && $(".dtitle h1") ? `${$(".dtitle h1 .tzh").textContent} · 0–N1 日语学习` : "0–N1 日语学习";
  if (keep || same) { scrollTo(0, y); if (scroller()) scroller().scrollTop = sy; }
  else scrollTo(0, 0);
}
addEventListener("hashchange", () => { if (lyricsOpen()) setOpen(0); pl.stopClip(); render(); });
addEventListener("n1jp:render", () => render({ keep: true }));

// ---------- 播放器 ----------
pl.subscribe((type) => {
  onPlayer(type);
  if (type !== "time") { syncUse(); syncEpisodeCard(); }
  if (type === "time") { if (pl.P.mode === "track") markTracks(); return; }
  followTrack(); markTracks(); listenFoot(); markClips();
  if (type === "heard") refreshSteps();
  if (pl.P.mode === "walk" || type === "walk") { redrawPractice(); redrawWalkPage(); }
  if (type === "error") toast(pl.P.error);
});
function markClips() {
  const on = pl.P.mode === "clip" && pl.playing() ? pl.P.clipKey : "";
  $$("[data-clip]").forEach((el) => el.classList.toggle("on", el.dataset.clip === on));
}
new ResizeObserver(() => document.documentElement.style.setProperty("--bar", `${$("#bar").hidden ? 0 : $("#bar").offsetHeight}px`)).observe($("#bar"));

// ---------- 点击和按键 ----------
const hear = (id) => data.playSide(data.known.get(id), "j");
Object.assign(ACTS, {
  hear: (b) => hear(b.dataset.id),
  form(b) { const d = data.known.get(b.dataset.id); if (d) pl.playClip(data.readFile(d), Number(b.dataset.s), Number(b.dataset.e), d.zh || "练习"); },
  mark(b) {
    data.mark(b.parentElement.dataset.card, b.dataset.right === "1");
    syncMarks(); refreshSteps();
    const n = $("[data-known]");
    if (n) n.textContent = $$('.wcard > .marks button[data-right="1"][aria-pressed="true"]').length;
  },
  toggle: () => pl.toggle(), prev: () => pl.skip(-1), next: () => pl.skip(1),
  zoom(b) { const img = $("img", b); if (!img.src) return; const dlg = $("#viewer"); $("img", dlg).src = img.src; dlg.classList.remove("big"); dlg.showModal(); },
  "zoom-size": () => $("#viewer").classList.toggle("big"),
  "zoom-close": () => $("#viewer").close(),
  async reload() { await data.loadCatalog(); await render(); pl.restore(); },
  sync: () => store.syncNow(),
  async "token-clear"() { store.clearToken(); store.sync.state = "off"; await data.loadCatalog(); render(); },
});
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-theme-set]");
  if (t) return setTheme(t.dataset.themeSet);
  const say = e.target.closest("[data-say]");
  if (say?.dataset.say) return hear(say.dataset.say);
  const b = e.target.closest("[data-act]");
  if (b && !b.disabled) ACTS[b.dataset.act]?.(b);
});
document.addEventListener("submit", async (e) => {
  if (e.target.id !== "tokenform") return;
  e.preventDefault();
  const msg = $("#tokenmsg"), btn = $("button", e.target);
  btn.disabled = true; msg.textContent = "正在检查…";
  try {
    await store.saveToken($("#token").value.trim(), $("#repo").value.trim());
    store.sync.state = "idle";
    await store.findAI([0]);
    await data.loadCatalog(); await store.syncNow(); pl.restore(); render(); toast("令牌保存好了");
  } catch (err) { msg.textContent = err.message; btn.disabled = false; }
});
// 用鼠标点过的按钮不留住焦点，不然接着按空格会再点一次它，翻不了卡片
document.addEventListener("click", (e) => { if (e.detail > 0) e.target.closest?.("button, a, summary, [role=button]:not(.flip)")?.blur(); });
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || $("dialog[open]") || e.target.closest("input, select, textarea")) return;
  // 用键盘走到某个按钮上时，空格和回车归那个按钮；卡片和歌词行例外
  const own = e.target.closest("button, a, summary, [role=button]");
  if (own && !own.matches(".ln, .flip") && (e.key === "Enter" || (e.code === "Space" && !lyricsOpen()))) return;
  if (runKeys(e)) return;
  if (e.code === "Space" && !e.target.closest("button, a, summary, [role=button]")) { e.preventDefault(); pl.toggle(); }
  else if (e.key === "ArrowLeft" && pl.P.track) { e.preventDefault(); pl.seekBy(-Number(opt("seek"))); }
  else if (e.key === "ArrowRight" && pl.P.track) { e.preventDefault(); pl.seekBy(Number(opt("seek"))); }
});

// ---------- 存记录的时机 ----------
let warned = "";
store.sync.onChange = () => {
  const el = $("#syncstate");
  if (el) el.textContent = syncText();
  if (LOCAL && store.sync.state === "error" && warned !== store.sync.error) toast((warned = store.sync.error));
};
store.sync.onData = () => {
  pl.restore();
  // 正在做题、看课或填东西时不重画
  if (!document.activeElement?.matches("input, select, textarea") && ["today", "courses", "record"].includes(route().tab)) render({ keep: true });
};
pl.whenPaused(() => store.syncNow());
addEventListener("pagehide", () => { pl.savePos(true); if (LOCAL) store.flush(); else if (store.dirty()) store.syncNow(); });
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "hidden") { pl.savePos(true); if (store.dirty()) store.syncNow(); return; }
  store.syncNow(); store.findAI([0]);
  if (Date.now() - data.catalogAt > 5 * 60000) { const v = data.catalog?.version, n = data.readyLevels.size; await data.loadCatalog(); if (data.catalog?.version !== v || data.readyLevels.size !== n) render({ keep: true }); }
});
addEventListener("online", async () => { await data.loadCatalog(); store.syncNow(); render({ keep: true }); });
setInterval(() => { if (store.dirty()) store.syncNow(); }, 180000);

// ---------- 网页更新 ----------
// 线上版先用存在手机里的网页，所以没网也马上打开；有新版就在后台换好，下次打开就是新的。
// 一直没关、离开 10 分钟以上再回来时才刷新：刚切回来就刷新会吃掉第一下点击
let fresh = false, leftAt = Date.now();
function watchVersion() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const had = !!sw.controller;
  sw.register("sw.js").catch(() => {});
  sw.addEventListener("controllerchange", () => { fresh = had; });
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "hidden") { leftAt = Date.now(); return; }
    if (LOCAL) return;
    if (fresh && Date.now() - leftAt > 600000 && !pl.playing() && !document.activeElement?.matches("input, select, textarea")) return location.reload();
    (await sw.getRegistration())?.update().catch(() => {});
  });
}

// ---------- 启动 ----------
(async () => {
  applyLook(); setTheme(theme()); fsIcon();
  main.innerHTML = `<div class="loading">正在打开…</div>`;
  watchVersion();
  if (LOCAL) await store.syncNow(); // 本机版先把记录文件读进来
  const found = store.findAI(); // 不等它：没连上也照样能学
  await Promise.race([found, new Promise((ok) => setTimeout(ok, 300))]);
  await Promise.all([store.scanDownloads(), data.loadCatalog()]);
  pl.restore();
  onPlayer("state");
  await render();
  if (data.catalog) await restoreLyrics();
  if (!LOCAL) store.syncNow();
})();
