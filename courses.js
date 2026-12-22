// 课程：级别切换 + 篇的卡片墙
import * as store from "./store.js";
import * as pl from "./player.js";
import * as data from "./data.js";
import { I, esc, ls, PAGES, ring, hours } from "./ui.js";
import { unitHref } from "./today.js";

PAGES.courses = async (r, alive, main) => {
  const cat = data.catalog;
  const here = data.currentUnit();
  const current = [r.a, ls.get("n1jp.level"), here?.level.id, data.firstReady()].find((id) => data.readyLevels.has(id)) || "n5";
  const v = cat.levels.find((x) => x.id === current);
  const tabs = data.PREFERRED.map((id) => cat.levels.find((x) => x.id === id)).filter(Boolean).map((x) => {
    const units = pl.unitsOf(x.id), done = units.filter(data.heardAll).length;
    const short = { ex: "试听", fy: "发音" }[x.id] || x.id.toUpperCase();
    return data.readyLevels.has(x.id)
      ? `<a class="ltab" href="#courses/${encodeURIComponent(x.id)}" ${x.id === current ? 'aria-current="true"' : ""}><b>${short}</b><small>${done}/${units.length} 学完</small></a>`
      : `<span class="ltab off" aria-disabled="true"><b>${short}</b><small>还没做好</small></span>`;
  }).join("");
  if (!v || !data.readyLevels.has(v.id)) { main.innerHTML = `<div class="courses"><nav class="levels" aria-label="级别">${tabs}</nav><div class="empty"><p>还没做好。</p></div></div>`; return; }
  ls.set("n1jp.level", v.id);
  const units = pl.unitsOf(v.id);
  const tracks = units.map(data.unitHeard), heard = tracks.reduce((s, x) => s + x.done, 0), total = tracks.reduce((s, x) => s + x.total, 0);
  const sec = units.reduce((s, u) => s + data.unitSec(u), 0);
  const kind = units[0]?.grouped ? "篇" : "课";
  main.innerHTML = `<div class="courses"><nav class="levels" aria-label="级别">${tabs}</nav>
    <div class="levelhead"><h1>${esc(v.name)}</h1><p class="muted"><span>${units.length} ${kind}</span><span>音频 ${hours(sec)}</span><span>听过 ${heard}/${total} 段</span></p>
      <progress max="${total || 1}" value="${heard}" aria-label="本级听过的比例"></progress></div>
    <div class="wall">${units.map((u, i) => {
      const h = tracks[i], cur = u === here;
      return `<a class="ucard ${cur ? "cur" : ""}" href="${unitHref(u)}" ${cur ? 'aria-current="true"' : ""}>
        <span class="uno">${esc(data.titleTag(u)) || `第 ${u.no} ${kind}`}${cur ? `<em>在学</em>` : ""}</span><strong>${data.titleHTML(u)}</strong>
        <span class="ufoot"><span class="muted">${h.total ? hours(data.unitSec(u)) : "还没有音频"}</span>${ring(h.done, h.total, `听过 ${h.done}/${h.total} 段`)}</span></a>`;
    }).join("")}</div></div>`;
  // 手机上七个级别一行放不下：选中的那个滑到中间
  const nav = main.querySelector(".levels"), on = nav.querySelector("[aria-current]");
  if (on) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
  if (r.a == null) main.querySelector(".ucard.cur")?.scrollIntoView({ block: "nearest" });
};
