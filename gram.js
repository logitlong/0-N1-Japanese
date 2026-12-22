// 语法：一屏一个语法点
import { mixHTML } from "./rich.js";
import { gramHTML, hide } from "./render.js";
import { $, $$, I, ACTS, onKey, swipe, prefs } from "./ui.js";
import { foot, hydrate } from "./unit.js";
import * as store from "./store.js";
import { gramMoreHTML } from "./net.js";

let G = null; // { p, box, i, off }
// 这个语法点的编号：课 + 这一课里第几个（和 lib/material.mjs 一样）
const gramId = (p, i) => { const g = p.points[i], same = p.points.filter((x) => x.lesson === g.lesson); return `${g.lesson}-g${same.indexOf(g) + 1}`; };
const key = (p) => `n1jp.gram.${p.unit.id}`;

export function gramStep(p, box) {
  G?.off?.();
  G = { p, box, i: Math.min(p.points.length - 1, Number(sessionStorage.getItem(key(p))) || 0) };
  if (sessionStorage.getItem("n1jp.jump")) {
    const k = p.points.findIndex((g) => g.items.some((x) => x.t === "ex" && !(store.S.cards[p.idOf(x)]?.n > 0)));
    if (k >= 0) G.i = k;
  }
  const names = p.points.map((g, i) => `<button class="gidx" data-act="gram" data-v="${i}"><i>${i + 1}</i><span>${g.name ? mixHTML(g.name) : "说明"}${g.more.filter((x) => x.name).map((x) => `<small>${mixHTML(x.name)}</small>`).join("")}</span></button>`).join("");
  box.innerHTML = `<div class="gramstep"><section class="panel fill"><div class="bar"><span class="muted" id="gpos"></span>
        <div class="toggles"><button class="chip" data-act="show" data-v="kana" aria-pressed="${prefs.kana}">假名</button><button class="chip" data-act="show" data-v="zh" aria-pressed="${prefs.zh}">中文</button></div></div>
      <div class="scroll" id="gbody"></div><div class="gnav" id="gnav"></div></section>
    <aside class="panel fill gindex" aria-label="语法点目录"><div class="scroll">${names}</div></aside></div>`;
  G.off = onKey((e) => {
    if (!G.box.isConnected || !$("#gbody")) return false;
    if (e.key === "ArrowLeft") { e.preventDefault(); show(G.i - 1); return true; }
    if (e.key === "ArrowRight") { e.preventDefault(); show(G.i + 1); return true; }
    return false;
  }, 1);
  swipe($("#gbody", box), { left: () => show(G.i + 1), right: () => show(G.i - 1) });
  show(G.i);
}
function show(i) {
  const { p } = G, n = p.points.length;
  G.i = Math.max(0, Math.min(n - 1, i));
  sessionStorage.setItem(key(p), G.i);
  const g = p.points[G.i], body = $("#gbody");
  body.innerHTML = `<article class="gpoint ${hide()}">${gramHTML(p, { ...g, n: G.i + 1 })}${gramMoreHTML(gramId(p, G.i))}</article>`;
  const art = body.firstElementChild;
  art.classList.toggle("sparse", !art.querySelector(".gex") && art.textContent.length < 160);
  body.scrollTop = 0;
  hydrate(body);
  $("#gpos").textContent = `语法点 ${G.i + 1} / ${n}`;
  const last = G.i === n - 1;
  $("#gnav").innerHTML = `<button class="btn soft" data-act="gram" data-v="${G.i - 1}" ${G.i ? "" : "disabled"}>${I.left}上一个</button><span class="grow"></span>
    ${last ? foot(p, "gram") : `<button class="btn primary" data-act="gram" data-v="${G.i + 1}">下一个语法点${I.right}</button>`}`;
  $$(".gidx").forEach((b) => b.setAttribute("aria-current", String(Number(b.dataset.v) === G.i)));
  $(`.gidx[data-v="${G.i}"]`)?.scrollIntoView({ block: "nearest", inline: "center" });
}
ACTS.gram = (b) => show(Number(b.dataset.v));
