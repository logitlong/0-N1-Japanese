// 学习台：一篇一页，五步（最后一步：编好了新内容的是「用」，没有的是「练」）
import * as store from "./store.js";
import * as pl from "./player.js";
import { richHTML } from "./rich.js";
import * as data from "./data.js";
import { stepAfter } from "./steps.js";
import { hide, teachingHTML, textBodyHTML, safePath } from "./render.js";
import { $, $$, I, esc, clock, ls, ACTS, PAGES, seg, prefs, toast } from "./ui.js";
import { wordsStep } from "./words.js";
import { gramStep } from "./gram.js";
import { drillStep } from "./practice.js";
import { useStep, whenUsed } from "./use.js";
import { kanaStep, bindKana } from "./kana-step.js";
import { openLyrics } from "./lyrics.js";
import { downloadBox } from "./downloads.js";
import { unitHref, nextThing } from "./today.js";

export let desk = null; // { p, step, lesson(听：左边显示哪一课) }
const brief = (label) => label.replace("认识 ", ""); // 步骤条上只写数字
const rr = () => window.dispatchEvent(new Event("n1jp:render"));

export function trackList(p, shown) {
  const tabs = p.unit.lessons.length > 1 ? `<div class="gtabs" role="group" aria-label="讲的是什么">${p.unit.lessons.map((l) => `<button data-act="tgroup" data-v="${esc(l.id)}" aria-pressed="${l.id === shown}">${esc(l.kind || "音频")}</button>`).join("")}</div>` : "";
  return tabs + p.unit.lessons.map((l) => {
    const rows = pl.tracksOf(l);
    // 原来的录音缺号的，照实写出来
    const have = new Map(rows.filter((t) => t.k !== "r").map((t) => [t.n ?? Number(t.k.slice(1)), t]));
    const max = Math.max(0, ...have.keys());
    const slots = [];
    for (let n = 1; n <= max; n++) slots.push(have.get(n) || { missing: n });
    const read = rows.find((t) => t.k === "r");
    if (read) slots.push(read);
    return `<section class="tgroup ${p.unit.lessons.length < 2 || l.id === shown ? "shown" : ""}" data-g="${esc(l.id)}">${l.kind ? `<h3>${esc(l.kind)}</h3>` : ""}${slots.map((t) => {
      if (t.missing) return `<div class="track missing"><span class="tico">${I.x}</span><span class="tname">讲解 ${t.missing}<small>原来的录音里没有这一段</small></span></div>`;
      const pos = store.S.pos[l.id], at = pos?.k === t.k ? pos.t : 0, done = !!store.S.heard[l.id]?.[t.k];
      const state = done ? "听过" : at > 1 ? `听到 ${clock(at)}` : "没听过";
      return `<button class="track ${done ? "heard" : ""}" data-act="track" data-lesson="${esc(l.id)}" data-k="${t.k}"><span class="tico">${I.play}</span>
        <span class="tname">${esc(pl.partLabel(l, t.k))}<small>${t.sec ? clock(t.sec) : ""} · <em data-state>${state}</em></small></span>${done ? `<span class="tdone">${I.check}</span>` : ""}
        <span class="tbar"><i data-w="${done ? 100 : t.sec ? Math.min(100, Math.round((at / t.sec) * 100)) : 0}"></i></span></button>`;
    }).join("") || `<p class="muted">这一课还没有音频。</p>`}</section>`;
  }).join("");
}
const widths = (root) => root.querySelectorAll("[data-w]").forEach((el) => el.style.setProperty("width", `${el.dataset.w}%`));
export function markTracks() {
  const t = pl.P.track;
  $$("[data-act=track]").forEach((b) => {
    const on = pl.P.mode === "track" && t && t.lesson === b.dataset.lesson && t.k === b.dataset.k;
    b.classList.toggle("on", !!on);
    const icon = on && pl.playing() ? "pause" : "play";
    const el = $(".tico", b);
    if (el.dataset.i !== icon) { el.dataset.i = icon; el.innerHTML = I[icon]; }
    if (!b.classList.contains("heard") && store.S.heard[b.dataset.lesson]?.[b.dataset.k]) { // 刚听完的，当场改成听过
      b.classList.add("heard"); $("[data-state]", b).textContent = "听过"; $(".tbar i", b)?.style.setProperty("width", "100%");
      $(".tname", b).insertAdjacentHTML("afterend", `<span class="tdone">${I.check}</span>`);
    }
    b.setAttribute("aria-label", `${icon === "pause" ? "暂停" : "播放"} ${$(".tname", b).textContent}`);
    if (on) {
      const d = pl.duration();
      if (d) { $(".tbar i", b)?.style.setProperty("width", `${Math.min(100, (pl.time() / d) * 100)}%`); const s = $("[data-state]", b); if (s && !b.classList.contains("heard")) s.textContent = `听到 ${clock(pl.time())}`; }
    }
  });
}
// 正在放的换了一课，左边跟着换
export function followTrack() {
  if (!desk || desk.step !== "listen" || pl.P.mode !== "track") return;
  const t = pl.P.track;
  if (t.lesson !== desk.lesson && desk.p.unit.lessons.some((l) => l.id === t.lesson)) { desk.lesson = t.lesson; showGroup(t.lesson); drawTeaching(); }
}
function showGroup(id) {
  $$(".tgroup").forEach((el) => el.classList.toggle("shown", el.dataset.g === id));
  $$(".gtabs button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === id)));
}
ACTS.tgroup = (b) => { desk.lesson = b.dataset.v; showGroup(desk.lesson); drawTeaching(); };
function drawTeaching() {
  const box = $("#teach");
  if (!box) return;
  const l = pl.info(desk.lesson)?.lesson;
  $("#teachname").textContent = l?.kind ? `老师讲的是${l.kind}` : "这一课的内容";
  box.innerHTML = teachingHTML(desk.p, l);
  box.scrollTop = 0;
  hydrate(box);
}

// 图片按需读
const imageUrls = [];
export function dropImages() { imageUrls.splice(0).forEach(URL.revokeObjectURL); }
export function hydrate(root) {
  $$(".c-hex", root).forEach((el) => el.style.setProperty("--hx", el.dataset.hex));
  $$("img[data-img]", root).forEach(async (img) => {
    try { if (!safePath(img.dataset.img)) return; const url = URL.createObjectURL(await store.fileBlob(img.dataset.img)); imageUrls.push(url); img.src = url; }
    catch (e) { img.closest("figure").innerHTML = `<p class="muted">这张图片现在看不到。${esc(e.message)}</p>`; }
  });
}

const toggles = () => `<div class="toggles"><button class="chip" data-act="show" data-v="kana" aria-pressed="${prefs.kana}">假名</button><button class="chip" data-act="show" data-v="zh" aria-pressed="${prefs.zh}">中文</button></div>`;
ACTS.show = (b) => {
  const k = b.dataset.v, on = !prefs[k];
  ls.set(`n1jp.${k}`, on ? "1" : "0");
  b.setAttribute("aria-pressed", String(on));
  $$(".reading, .wgrid, .gpoint").forEach((el) => el.classList.toggle(`no${k}`, !on));
};
ACTS.track = (b) => {
  const { lesson, k } = b.dataset, t = pl.P.track;
  if (desk && lesson !== desk.lesson) { desk.lesson = lesson; drawTeaching(); }
  if (pl.P.mode === "track" && !pl.P.error && t?.lesson === lesson && t.k === k) pl.toggle(); else pl.playTrack(lesson, k);
};

// 这一步的主按钮：没做完就做这一步，做完了去下一步
export function primaryFor(p, key) {
  const steps = data.stepsOf(p), me = steps.find((s) => s.key === key), nx = stepAfter(steps, key);
  if (key === "drill" && !me) return `<a class="btn" href="${unitHref(p.unit, "use")}">${I.left}回到「用」</a>`;
  if (me?.complete) return nx ? `<a class="btn primary" href="${unitHref(p.unit, nx.key)}">下一步：${nx.name}${I.right}</a>` : `<a class="btn primary" href="#today">这一${p.unit.grouped ? "篇" : "课"}做完了，回今天${I.right}</a>`;
  return "";
}
export const skipNext = (p, key) => { const nx = stepAfter(data.stepsOf(p), key); return nx ? `<a class="btn quiet" href="${unitHref(p.unit, nx.key)}">下一步：${nx.name}${I.right}</a>` : ""; };
export const foot = (p, key, primary) => primaryFor(p, key) || `${skipNext(p, key)}${primary || ""}`;
export function refreshSteps() {
  if (!desk) return;
  const steps = data.stepsOf(desk.p);
  for (const s of steps) { const el = $(`.step[data-k="${s.key}"]`); if (el) { $("small", el).textContent = brief(s.label); el.classList.toggle("done", s.complete); } }
}

// “听”这一步最下面的大按钮：正在放就写正在听，放完一段就指到下一段，全听过了就去下一步
export function listenFoot() {
  const box = $("#lfoot"), p = desk?.p;
  if (!box || desk.step !== "listen") return;
  const has = (t) => t && p.info.tracks.find((x) => x.lesson === t.lesson && x.k === t.k), now = pl.P.mode === "track" && pl.playing() && has(pl.P.track);
  const go = now || nextThing(p).track, began = go && (store.S.pos[go.lesson]?.k === go.k || p.info.tracks.some((x) => store.S.heard[x.lesson]?.[x.k]));
  const l = go && pl.info(go.lesson).lesson;
  const main = go ? `<button class="btn primary" data-main data-lesson="${esc(go.lesson)}" data-k="${go.k}">${now ? I.pause : I.play}${now ? "正在听" : began ? "接着听" : "开始听"}${esc(l.kind || "")}${esc(pl.partLabel(l, go.k))}</button>` : "";
  const html = (now ? skipNext(p, "listen") + main : foot(p, "listen", main));
  if (box.dataset.h === html) return;
  box.dataset.h = html; box.innerHTML = html;
  const b = $("[data-main]", box);
  if (b) b.onclick = () => ACTS.track(b);
}
pl.resumeAfterClip(() => document.body.dataset.page === "unit" && ["listen", "text", "words", "gram"].includes(desk?.step));
async function listenStep(p, box) {
  const u = p.unit, t = pl.P.mode === "track" && u.lessons.some((l) => l.id === pl.P.track.lesson) ? pl.P.track : null;
  const thing = nextThing(p);
  desk.lesson = t?.lesson || thing.track?.lesson || (u.lessons.find((l) => p.info.tracks.some((x) => x.lesson === l.id && !store.S.heard[l.id]?.[x.k])) || u.lessons[0]).id;
  // 只有录音、没有文字的（试听）：一张播放卡就够了
  if (!p.words.length && !p.points.length && !p.sentences.length && !p.content.text.length) {
    box.innerHTML = `<section class="panel solo"><span class="orb">${I.ear}</span><p class="muted">这一课只有声音，没有文字，直接听就行。</p>${trackList(p, desk.lesson)}${store.LOCAL ? "" : `<div data-dl="unit:${esc(u.id)}">${downloadBox(`unit:${u.id}`)}</div>`}<div class="row" id="lfoot"></div></section>`;
    listenFoot();
    widths(box);
    return;
  }
  box.innerHTML = `<div class="listen">
    <section class="panel fill"><div class="bar"><h2 id="teachname"></h2>${toggles()}</div><div class="scroll" id="teach"></div></section>
    <aside class="panel fill tracks" aria-label="音频"><div class="scroll">${trackList(p, desk.lesson)}${store.LOCAL ? "" : `<div data-dl="unit:${esc(u.id)}">${downloadBox(`unit:${u.id}`)}</div>`}</div>
      <div class="sidefoot" id="lfoot"></div></aside></div>`;
  if (p.content.lead.length) bindKana($("#teach"), hydrate);
  listenFoot();
  widths(box);
  drawTeaching();
}

function textStep(p, box) {
  const u = p.unit, can = p.sentences.some((s) => data.hasTimes(p.find(s), "j"));
  box.innerHTML = `<section class="panel fill textstep"><div class="bar"><h2 class="nophone">${p.info.sentenceName}</h2>${toggles()}<span class="grow"></span>
      ${can ? `<button class="btn primary" data-act="like-song">${I.lyric}<span><i class="nophone">像</i>歌词<i class="nophone">一样听</i></span></button>` : `<span class="muted nosay">这一${u.grouped ? "篇" : "课"}的录音还没有按句分好时间</span>`}</div>
    <div class="scroll" id="reading"><div class="reading ${hide()}">${textBodyHTML(p)}<div class="stepfoot">${foot(p, "text")}</div></div></div></section>`;
  hydrate(box);
  if (sessionStorage.getItem("n1jp.jump")) {
    const el = [...box.querySelectorAll(".sent")].find((x) => !x.querySelector('[aria-pressed="true"]'));
    el?.scrollIntoView({ block: "center" });
  }
}
ACTS["like-song"] = () => openLyrics({ what: "text", scope: "unit", unit: desk.p.unit, start: true });

const VIEWS = { listen: listenStep, kana: (p, box, alive) => kanaStep(p, box, alive, { hydrate, foot, refreshSteps }), text: textStep, words: wordsStep, gram: gramStep, drill: drillStep, use: (p, box, alive) => useStep(p, box, alive, { foot, unitHref }) };
whenUsed(() => refreshSteps());
PAGES.unit = async (r, alive, main) => {
  const u = pl.unit(r.a) || pl.info(r.a)?.unit;
  if (!u) { main.innerHTML = `<div class="empty"><p>没有这一课。</p><a class="btn" href="#courses">回课程</a></div>`; return; }
  if (desk?.p.unit !== u) main.innerHTML = `<div class="loading">正在读…</div>`;
  const p = await data.loadUnit(u);
  if (!alive()) return;
  const steps = data.stepsOf(p);
  const extra = r.b === "drill" && p.info.useId && p.info.drillIds.length; // 有「用」的篇，「练」不在步骤里，但还打得开
  const key = extra || steps.some((s) => s.key === r.b) ? r.b : nextThing(p).step.key;
  dropImages();
  desk = { p, step: key };
  const note = p.failed ? `<p class="note">有些内容现在读不出来。${esc(p.failed)} <button class="btn" data-act="reload">再试一次</button></p>`
    : u.lessons.some((l) => l.handout) && !p.sentences.length && !p.words.length && !p.points.length ? `<p class="note">这一${u.grouped ? "篇" : "课"}的文字内容还没做好，可以先听。</p>` : "";
  main.innerHTML = `<div class="desk" data-step="${key}">
    <div class="deskhead"><div class="dtitle"><a class="goback" href="#courses/${encodeURIComponent(u.level.id)}" aria-label="回课程">${I.left}</a><h1>${data.titleHTML(u)}</h1><span class="dno">${esc(data.placeName(u))}${p.content.fromAudio ? " · 根据录音整理" : ""}</span><a class="tbtn dgear" href="#settings" aria-label="设置">${I.gear}</a></div>
      <nav class="steps" aria-label="学习步骤" ${steps.length < 2 ? "hidden" : ""}>${steps.map((s, i) => `<a class="step ${s.complete ? "done" : ""}" data-k="${s.key}" href="${unitHref(u, s.key)}" ${s.key === key ? 'aria-current="step"' : ""}><i>${i + 1}</i><b>${s.name}</b><small>${brief(s.label)}</small></a>`).join("")}</nav></div>
    ${note}<div class="stage" id="stage"></div></div>`;
  $(".step[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  await VIEWS[key](p, $("#stage"), alive);
  sessionStorage.removeItem("n1jp.jump");
  markTracks();
};
