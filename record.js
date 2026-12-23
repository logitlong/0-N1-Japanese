// 记录：学习日历和几个大数字；设置
import * as store from "./store.js";
import * as pl from "./player.js";
import { dayKey, addDays, lessonOfCard } from "./srs.js";
import { streak, daySum } from "./steps.js";
import * as data from "./data.js";
import { onlineGroups } from "./downloads.js";
import { richHTML, pitchHTML } from "./rich.js";
import { hide } from "./render.js";
import { $, I, esc, ls, ACTS, PAGES, seg, hours, toast, OPTIONS, opt, isOn, setOpt } from "./ui.js";

let month = null, picked = null;
const pad = (n) => String(n).padStart(2, "0");

const clock = (at) => new Date(at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
const phoneText = (o) => (!o ? "" : o.error ? `和手机的记录暂时没合上：${o.error}` : o.at ? `已经和手机的记录合在一起（${clock(o.at)}）。` : "");
export function syncText() {
  const s = store.sync;
  if (store.LOCAL) return s.state === "error" ? s.error : `学习记录存在这台 Mac 上，改完马上写进文件，每天留一份备份。${phoneText(store.online)}`;
  if (s.state === "off") return "还没填令牌，记录只存在这台设备上。";
  if (s.state === "syncing") return "正在同步…";
  if (s.state === "error") return s.error;
  if (s.state === "ok") return `已同步（${clock(s.at)}）`;
  return store.dirty() ? "有还没同步的记录。" : "还没同步过。";
}

function dayDetail(day) {
  const S = store.S, sum = daySum(S.days, day);
  const inDay = (at) => at && dayKey(at) === day;
  const heard = [];
  for (const [lid, parts] of Object.entries(S.heard)) {
    const x = pl.info(lid);
    if (!x) continue;
    for (const [k, at] of Object.entries(parts)) if (inDay(at)) heard.push({ x, k });
  }
  const cards = new Map();
  for (const [id, c] of Object.entries(S.cards)) if (c.n > 0 && inDay(c.at)) { const x = pl.info(lessonOfCard(id)); if (x) { const v = cards.get(x.unit) || { n: 0, ok: 0 }; v.n++; v.ok += c.r === 1 ? 1 : 0; cards.set(x.unit, v); } }
  const [, m, d] = day.split("-").map(Number);
  return `<h2>${m} 月 ${d} 日</h2><p class="muted">${sum.sec || sum.n ? `学了 ${hours(sum.sec)}${sum.n ? `，练了 ${sum.n} 次` : ""}` : "这天没有学。"}</p>
    ${heard.length ? `<h3>听完的</h3><ul>${heard.map(({ x, k }) => `<li><a href="#unit/${encodeURIComponent(x.unit.id)}/listen"><span class="rt">${data.titleHTML(x.unit)}</span><small>${esc(data.placeName(x.unit))} · ${esc(pl.trackLabel(x.lesson, k))}</small></a></li>`).join("")}</ul>` : ""}
    ${cards.size ? `<h3>练过的</h3><ul>${[...cards].map(([u, v]) => `<li><a href="#unit/${encodeURIComponent(u.id)}"><span class="rt">${data.titleHTML(u)}</span><small>${esc(pl.unitName(u))} · ${v.n} 个，会 ${v.ok}</small></a></li>`).join("")}</ul>` : ""}`;
}

PAGES.record = async (r, alive, main) => {
  const S = store.S, today = dayKey();
  month ||= today.slice(0, 7); picked ||= today;
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1), count = new Date(y, m, 0).getDate(), lead = (first.getDay() + 6) % 7;
  const level = (sec, n) => (!sec && !n ? 0 : sec < 600 ? 1 : sec < 1800 ? 2 : sec < 3600 ? 3 : 4);
  const cells = Array.from({ length: lead }, () => `<span></span>`).concat(Array.from({ length: count }, (_, i) => {
    const key = `${month}-${pad(i + 1)}`, s = daySum(S.days, key);
    return `<button class="day l${level(s.sec, s.n)} ${key === today ? "today-day" : ""}" data-act="day" data-v="${key}" aria-pressed="${key === picked}" aria-label="${m} 月 ${i + 1} 日，${Math.round(s.sec / 60)} 分钟">${i + 1}${s.sec >= 60 ? `<small>${Math.round(s.sec / 60)}分</small>` : ""}</button>`;
  }));
  const draw = (words, sents) => {
    const total = Object.keys(S.days).reduce((a, k) => a + daySum(S.days, k).sec, 0);
    const units = data.catalog.levels.flatMap((v) => pl.unitsOf(v.id)).filter(data.heardAll).length;
    const stat = (v, n) => `<div class="stat"><b>${v}</b><span>${n}</span></div>`;
    main.innerHTML = `<div class="record"><div class="rhead"><h1>记录</h1></div>
      <div class="bigs">${stat(hours(total), "总共学了")}${stat(`${streak(S.days, today, addDays)} <i>天</i>`, "连续学习")}${stat(words, "认识的单词")}${stat(sents, "会说的句子")}${stat(units, "学完的篇")}</div>
      <section class="panel cal"><div class="calhead"><button class="btn round" data-act="month" data-v="-1" aria-label="上个月">${I.left}</button><h2>${y} 年 ${m} 月</h2><button class="btn round" data-act="month" data-v="1" aria-label="下个月" ${month >= today.slice(0, 7) ? "disabled" : ""}>${I.right}</button></div>
        <div class="grid">${"一二三四五六日".split("").map((d) => `<em>${d}</em>`).join("")}${cells.join("")}</div>
        <p class="legend muted">颜色越深学得越久 <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i></p></section>
      <section class="panel daybox" aria-live="polite">${dayDetail(picked)}</section></div>`;
  };
  // 单词还是句子，看练习条目的类型
  const { drills } = await data.drillsFor(data.startedLessons());
  if (!alive()) return;
  const type = new Map(drills.map((d) => [d.id, d.type]));
  const ok = Object.entries(S.cards).filter(([, c]) => c.r === 1);
  const words = ok.filter(([id]) => type.get(id) === "word").length;
  draw(words, ok.length - words);
};
const again = () => window.dispatchEvent(new Event("n1jp:render"));
ACTS.day = (b) => { picked = b.dataset.v; again(); };
ACTS.month = (b) => { const [y, m] = month.split("-").map(Number), d = new Date(y, m - 1 + Number(b.dataset.v), 1); month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; picked = month === dayKey().slice(0, 7) ? dayKey() : `${month}-01`; again(); };

// ---------- 设置 ----------
const THEMES = [["auto", "跟随系统"], ["light", "白天"], ["dark", "夜间"]];
const SIZES = [["s", "小"], ["m", "标准"], ["l", "大"], ["xl", "特大"]];
const optSeg = (k, items, label) => `<div class="seg" role="group" aria-label="${label}">${items.map(([v, n]) => `<button data-act="opt" data-k="${k}" data-v="${v}" aria-pressed="${opt(k) === v}">${n}</button>`).join("")}</div>`;
const sw = (k, label, on = isOn(k)) => `<button class="switch" role="switch" data-act="switch" data-k="${k}" aria-checked="${on}" aria-label="${label}"></button>`;
const SAMPLE = [["今日", "きょう"], "の", ["夜空", "よぞら"], "は", { c: "red", r: ["きれい"] }, "ですね。"];
const preview = (mem) => `<div class="preview ${hide()}" aria-label="预览"><p class="ja" lang="ja">${richHTML(SAMPLE)}</p><p class="zh muted">今天的夜空真美啊。</p>${mem ? `<div class="wk">${pitchHTML("よぞら", [1])}</div><p class="mem">记法：よ(夜)+ぞら(空)</p>` : ""}</div>`;
const KEYS = [
  ["背单词、先说后对、复习", [["翻面", ["空格"]], ["翻面后：认识、说对了", ["空格"]], ["翻面后：不认识、没说对", ["D"]], ["再听一遍", ["R"]], ["撤销上一个", ["Z"]], ["单词卡上一张、下一张", ["←", "→"]]]],
  ["听的时候", [["播放、暂停", ["空格"]], ["快退、快进", ["←", "→"]], ["上一个、下一个语法点", ["←", "→"]], ["收起歌词页、退出复习", ["Esc"]]]],
  ["进阶测验、错题本", [["选第几个", ["1", "2", "3", "4"]], ["再听一遍", ["R"]], ["提交、下一题", ["回车"]]]],
  ["笔记", [["上一行、下一行", ["↑", "↓"]], ["展开、收起", ["→", "←"]], ["翻开、盖回", ["空格"]], ["练这一枝", ["P"]], ["搜索", ["/"]], ["全部快捷键", ["?"]]]],
];

PAGES.settings = async (r, alive, main) => {
  const theme = ["light", "dark"].includes(ls.get("theme")) ? ls.get("theme") : "auto";
  const row = (title, hint, control) => `<div class="setrow"><div><b>${title}</b>${hint ? `<p class="muted">${hint}</p>` : ""}</div>${control}</div>`;
  let groups = [
    ["look", "外观和字号", I.type, `
      ${preview()}
      ${row("日语字号", "课文、单词、例句和歌词页", optSeg("jp", SIZES, "日语字号"))}
      ${row("界面字号", "菜单、按钮、中文解释，日语也会一起变", optSeg("ui", SIZES, "界面字号"))}
      ${row("日语字体", "教科书体最接近手写的样子", optSeg("jf", [["mincho", "明朝体"], ["gothic", "黑体"], ["kyokasho", "教科书体"]], "日语字体"))}
      ${row("白天和夜间", "", `<div class="seg" role="group" aria-label="白天和夜间">${THEMES.map(([k, n]) => `<button data-theme-set="${k}" aria-pressed="${k === theme}">${n}</button>`).join("")}</div>`)}
      ${row("动画", "翻卡、展开歌词页时的过渡", sw("motion", "动画"))}`],
    ["show", "显示什么", I.eye, `
      ${preview(true)}
      ${row("汉字上的假名", "", sw("kana", "汉字上的假名"))}
      ${row("中文意思", "关掉以后，课文和单词只看日语", sw("zh", "中文意思"))}
      ${row("声调线", "假名上下的高低线和数字", sw("pitch", "声调线"))}
      ${row("单词记法", "老师讲的联想和拆字", sw("mem", "单词记法"))}
      ${row("重点颜色", "老师标红、标蓝和画波浪线的地方", sw("color", "重点颜色"))}`],
    ["cards", "单词卡和复习", I.layers, `
      ${row("单词卡正面", "", optSeg("face", [["kanji", "汉字"], ["kana", "假名"], ["zh", "中文"]], "单词卡正面"))}
      ${row("出现的顺序", "", optSeg("order", [["book", "按课文"], ["mix", "打乱"]], "出现的顺序"))}
      ${row("翻面时自动读", "翻过来就放老师的原声", sw("flipsay", "翻面时自动读"))}
      ${row("先放中文录音", "“先说后对”和复习时，每张卡先读一遍中文", sw("zhsay", "先放中文录音"))}
      ${row("每天新卡", "今天复习里，没练过的最多加几个", optSeg("new", ["10", "20", "30", "50"].map((v) => [v, v]), "每天新卡"))}`],
    ["listen", "听音频", I.ear, `
      ${row("播放速度", "播放条上也能随时换", seg("setrate", [0.75, 0.9, 1, 1.25, 1.5].map((v) => [String(v), v === 1 ? "原速" : `${v}×`]), String(pl.P.rate), "播放速度"))}
      ${row("听完自动放下一段", "讲解 1 放完接着放讲解 2", sw("next", "听完自动放下一段"))}
      ${row("快进、快退", "按左右键一次跳多少", optSeg("seek", ["5", "10", "15", "30"].map((v) => [v, `${v} 秒`]), "快进、快退"))}
      ${row("歌词页每句只听一遍", "朗读版原来每句念三遍", sw("once", "歌词页每句只听一遍", pl.P.once))}
      ${row("留给自己说的时间", "跟读和走路练时，每句后面停多久", optSeg("gap", [["s", "短"], ["m", "标准"], ["l", "长"]], "留给自己说的时间"))}`],
    !store.ai.on && store.ai.pc && store.ready() && ["ai", "AI", I.spark, row("现在没连上", "批改、说话识别、出新卷子、编新的一集，用的是这台电脑上的 AI。从学习地图点进来，服务会自动打开。", `<button class="btn" data-act="ai-find">再连一次</button>`)],
    store.ai.on && ["ai", "AI", I.spark, `
      ${row("每天自动编一集", "用你学过的词编一段新对话，一个 AI 写，另一个 AI 检查", sw("epauto", "每天自动编一集"))}
      ${row("用哪个 AI", "Claude、Gemini、GPT 都能选，模型和思考强度也能换", `<span class="muted">点右上角的按钮选</span>`)}`],
    ["goal", "每天的目标", I.target, `${row("每天学多久", "今天页上会显示完成了多少", optSeg("goal", ["15", "30", "45", "60", "90"].map((v) => [v, `${v} 分`]), "每天学多久"))}`],
    !matchMedia("(hover: none) and (max-width: 700px)").matches && ["keys", "快捷键", I.keyboard, KEYS.map(([t, list]) => `<h3 class="keyt">${t}</h3><ul class="keys">${list.map(([n, ks]) => `<li><span>${n}</span><span>${ks.map((k) => `<kbd>${k}</kbd>`).join("")}</span></li>`).join("")}</ul>`).join("") + `<p class="muted keynote">和合格線是同一套。也可以用数字：1 不认识，2 认识。</p>`],
    ["data", "学习记录", I.box, `
      ${row("记录存在哪里", `<span id="syncstate" role="status">${esc(syncText())}</span>`, store.LOCAL ? "" : `<button class="btn" data-act="sync">立即同步</button>`)}
      ${row("导出一份", "听过哪些、认识哪些词，存成一个文件", `<button class="btn" data-act="export">${I.down}导出</button>`)}
      ${row("恢复默认设置", "只改这一页的选项，学习记录不动", `<button class="btn" data-act="opt-reset">恢复</button>`)}`],
  ].filter(Boolean);
  if (!store.LOCAL) { const o = onlineGroups(); groups = store.ready() ? [groups[0], o.down, ...groups.slice(1), o.token] : [o.token, ...groups]; }
  main.innerHTML = `<div class="settings"><div class="rhead"><h1>设置</h1><p class="muted">改了马上生效，只影响这台设备。</p></div>
    <div class="setwrap"><nav class="setnav" aria-label="设置分类">${groups.map(([k, n, icon], i) => `<button data-act="goset" data-v="${k}" aria-current="${!i}">${icon}${n}</button>`).join("")}</nav>
    <div class="setmain">${groups.map(([k, n, , html]) => `<section class="panel" id="set-${k}"><h2>${n}</h2>${html}</section>`).join("")}</div></div></div>`;
};
// 滚到哪一组，左边就亮哪一组
addEventListener("scroll", () => {
  const nav = $(".setnav");
  if (!nav || nav.dataset.hold) return;
  const list = [...document.querySelectorAll('.setmain > [id^="set-"]')], end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  const on = end ? list.at(-1) : list.findLast((el) => el.getBoundingClientRect().top < innerHeight * .35) || list[0];
  nav.querySelectorAll("button").forEach((b) => b.setAttribute("aria-current", String(on.id === `set-${b.dataset.v}`)));
}, { passive: true });
ACTS.goset = (b) => {
  const nav = $(".setnav");
  nav.dataset.hold = "1"; clearTimeout(ACTS.goset.t); ACTS.goset.t = setTimeout(() => delete nav.dataset.hold, 700);
  nav.querySelectorAll("button").forEach((x) => x.setAttribute("aria-current", String(x === b)));
  $(`#set-${b.dataset.v}`).scrollIntoView({ behavior: "instant", block: "start" });
};
ACTS.opt = (b) => {
  setOpt(b.dataset.k, b.dataset.v);
  b.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
};
ACTS.switch = (b) => {
  const on = b.getAttribute("aria-checked") !== "true", k = b.dataset.k;
  if (k === "once") pl.setOnce(on); else setOpt(k, on ? "1" : "0");
  b.setAttribute("aria-checked", String(on));
  if (k === "kana" || k === "zh") document.querySelectorAll(".preview").forEach((el) => el.classList.toggle(`no${k}`, !on));
};
ACTS.setrate = (b) => { pl.setRate(Number(b.dataset.v)); again(); };
ACTS["opt-reset"] = () => { for (const k of Object.keys(OPTIONS)) setOpt(k, OPTIONS[k][0]); pl.setRate(1); pl.setOnce(false); again(); toast("设置恢复成默认的了"); };
ACTS.export = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(store.S, null, 1)], { type: "application/json" })), a = document.createElement("a");
  a.href = url; a.download = `0–N1日语学习记录-${dayKey()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
