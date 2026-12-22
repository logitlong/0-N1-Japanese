// 发音篇的「假名」这一步：看表（点了听、看写法、易混假名）和小练习
import * as store from "./store.js";
import * as pl from "./player.js";
import * as data from "./data.js";
import { kanaBind, kanaDrill, cellsOf } from "./kana.js";
import { leadHTML } from "./render.js";
import { stamp } from "./merge.js";
import { $, seg, ls, ACTS, toast } from "./ui.js";

const play = (c) => { const x = data.kana?.at?.[c.id]; if (x) pl.playClip(data.kana.f, x[0], x[1], c.h || "假名"); else toast("这个假名还没有声音"); };
export const bindKana = (root, hydrate) => kanaBind(root, { play, hydrate });

let drill = null;
export async function kanaStep(p, box, alive, { hydrate, foot, refreshSteps }) {
  const view = ls.get("n1jp.kana.drill") === p.unit.id ? "drill" : "table", all = ls.get("n1jp.kana.all") === "1";
  const no = p.unit.no || 1;
  box.innerHTML = `<section class="panel fill kanastep"><div class="bar">${seg("kanaview", [["table", "看表"], ["drill", "练习"]], view, "看表还是练习")}
      <span class="grow"></span>${view === "drill" && no > 1 ? `<button class="chip" data-act="kanaall" aria-pressed="${all}">连前面学过的一起练</button>` : ""}</div>
    <div class="scroll"><div class="${view === "table" ? "lead" : "kdrill"}" id="kbox"></div><div class="stepfoot">${foot(p, "kana")}</div></div></section>`;
  const el = $("#kbox"), again = () => kanaStep(p, box, alive, { hydrate, foot, refreshSteps });
  ACTS.kanaview = (b) => { ls.set("n1jp.kana.drill", b.dataset.v === "drill" ? p.unit.id : ""); again(); };
  ACTS.kanaall = () => { ls.set("n1jp.kana.all", all ? "0" : "1"); again(); };
  drill?.destroy(); drill = null;
  if (view === "table") { el.innerHTML = leadHTML(p); bindKana(el, hydrate); hydrate(el); return; }
  const mine = cellsOf(p.content.lead);
  let cells = mine;
  if (all && no > 1) {
    el.innerHTML = `<p class="muted">正在读…</p>`;
    cells = cellsOf([...(await data.kanaBefore(p.unit)), ...p.content.lead]);
    if (!alive() || !el.isConnected) return;
  }
  drill = kanaDrill({ cells, el, play, onEnd: ({ right, n }) => {
    const key = `${p.unit.id}/kana`, old = store.S.use[key];
    if (old && old.right / old.n > right / n) return; // 留最好的一次
    store.update((S) => { S.use[key] = { right, n, at: stamp(old?.at) }; });
    refreshSteps();
    $(".stepfoot", box).innerHTML = foot(p, "kana");
  } });
}
