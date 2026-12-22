// 课文、单词、语法的画法
import * as store from "./store.js";
import * as pl from "./player.js";
import { esc, richHTML, pitchOf, mixHTML } from "./rich.js";
import { plain } from "./content.js";
import { hasTimes, readFile, voiceName } from "./data.js";
import { I, prefs } from "./ui.js";
import { kanaHTML, alikeHTML, table2HTML } from "./kana.js";

export const hide = () => `${prefs.kana ? "" : "nokana"} ${prefs.zh ? "" : "nozh"}`;
export const check = (b) => (b?.review ? `<span class="tag">待核对</span>` : "");
export const zhHTML = (t) => (t?.length ? `<div class="zh">${mixHTML(t)}</div>` : "");
const noBullet = (rich) => (Array.isArray(rich) && typeof rich[0] === "string" ? [rich[0].replace(/^\s*[*•]\s*/, ""), ...rich.slice(1)] : rich);
export const safePath = (p) => typeof p === "string" && /^(data|audio)\//.test(p) && !p.split("/").includes("..") && !p.includes("\\");

export function playButton(d, label) {
  if (!hasTimes(d, "j")) return `<span class="say none" aria-hidden="true"></span>`;
  return `<button class="say${d.by === "tts" ? " tts" : ""}" data-act="hear" data-id="${esc(d.id)}" data-clip="${esc(pl.clipKey(readFile(d), d.js, d.je))}" aria-label="听 ${esc(label)}" title="${d.by === "tts" ? "电脑读音（朗读版里没有找到这个词单独念的地方）" : "听原声"}">${I.sound}</button>`;
}
export function formsHTML(d) {
  const list = hasTimes(d, "j") && Array.isArray(d.forms) ? d.forms : [];
  const chips = list.map((f) => (f?.f && f.e > f.s ? `<button class="form" data-act="form" data-id="${esc(d.id)}" data-s="${Number(f.s)}" data-e="${Number(f.e)}" data-clip="${esc(pl.clipKey(readFile(d), f.s, f.e))}" aria-label="听${esc(f.f)}">${I.sound}<span lang="ja">${esc(f.f)}</span></button>` : "")).join("");
  return chips ? `<div class="forms">${chips}</div>` : "";
}
export function marks(id, words) {
  if (!id) return "";
  const r = store.S.cards[id]?.r, [yes, no] = words ? ["认识", "不认识"] : ["会", "不会"];
  return `<div class="marks" data-card="${esc(id)}"><button data-act="mark" data-right="1" aria-pressed="${r === 1}">${yes}</button><button data-act="mark" data-right="0" aria-pressed="${r === 0}">${no}</button></div>`;
}
export function syncMarks(root = document) {
  root.querySelectorAll("[data-card]").forEach((el) => {
    const r = store.S.cards[el.dataset.card]?.r;
    el.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(r === Number(b.dataset.right))));
  });
}

// 例句、课文句子：点文字或喇叭听原声
export function sentenceHTML(p, b, { big } = {}) {
  const d = p.find(b), can = hasTimes(d, "j");
  return `<div class="sent ${big ? "big" : ""}">
    <div class="sline">${b.n != null ? `<span class="no">${esc(b.n)}</span>` : ""}<p class="ja" lang="ja" ${can ? `data-say="${esc(d.id)}"` : ""}>${richHTML(b.rich)}${check(b)}</p>${playButton(d, plain(b.rich))}</div>
    ${b.romaji ? `<div class="romaji">${esc(b.romaji)}</div>` : ""}${zhHTML(b.zh)}${under(p, b)}${marks(p.idOf(b))}</div>`;
}
const miniWord = (p, b) => {
  const d = p.find(b), can = hasTimes(d, "j");
  return `<li class="mini"><span class="ja" lang="ja" ${can ? `data-say="${esc(d.id)}"` : ""}>${richHTML(b.rich)}</span><span class="wk">${pitchOf(b)}</span><span class="zh">${mixHTML(b.zh)}${check(b)}</span>${can ? playButton(d, plain(b.rich)) : ""}${b.mem?.length ? `<span class="mem">${mixHTML(b.mem)}</span>` : ""}</li>`;
};
function under(p, b) {
  return `${(b.notes || []).map((x) => blockHTML(p, x)).join("")}${b.words?.length ? `<ul class="minis">${b.words.map((x) => miniWord(p, x)).join("")}</ul>` : ""}${b.examples?.length ? `<div class="subex">${b.examples.map((x) => sentenceHTML(p, x)).join("")}</div>` : ""}`;
}
export function wordCardHTML(p, b, more = "") {
  const d = p.find(b), can = hasTimes(d, "j"), depth = Math.min(3, Math.max(0, Number(b.depth) || 0));
  const extra = (b.mem?.length ? `<div class="mem">记法：<span>${mixHTML(b.mem)}</span></div>` : "") + under(p, b);
  const long = b.examples?.length || plain(b.rich).length > 9 || (plain(b.mem).length + plain(b.zh).length) > 44;
  return `<article class="wcard ${long ? "wide" : ""} ${depth ? "derived" : ""}">
    <header><h3 class="ja" lang="ja" ${can ? `data-say="${esc(d.id)}"` : ""}>${richHTML(b.rich)}</h3>${playButton(d, plain(b.rich))}</header>
    <div class="wk">${pitchOf(b)}</div>
    <div class="wz">${zhHTML(b.zh)}${b.pos ? `<span class="pos">${mixHTML(b.pos)}</span>` : ""}${check(b)}</div>
    ${formsHTML(d)}
    ${extra ? `<div class="wx">${extra}</div>` : ""}${more}${marks(p.idOf(b), true)}</article>`;
}
// 读法表：一格一个，点了就听
export function numsHTML(p, g) {
  return `<div class="nums">${g.items.map((b) => {
    const d = p.find(b), can = hasTimes(d, "j");
    return `<${can ? `button data-say="${esc(d.id)}"` : "div"} class="num"><b class="ja" lang="ja">${esc(plain(b.rich))}</b><span class="wk">${pitchOf(b)}</span>${b.zh ? `<span class="zh">${mixHTML(b.zh)}</span>` : ""}</${can ? "button" : "div"}>`;
  }).join("")}</div>`;
}
export function blockHTML(p, b) {
  switch (b?.t) {
    case "h": return `<h4>${mixHTML(b.rich)}${check(b)}</h4>`;
    case "text": return b.sents?.length ? b.sents.map((x) => sentenceHTML(p, { ...x, t: "ex", lesson: b.lesson }, { big: true })).join("") + (b.sents.some((x) => x.zh) ? "" : zhHTML(b.zh)) + check(b) : sentenceHTML(p, b, { big: true });
    case "ex": return sentenceHTML(p, b);
    case "nums": return numsHTML(p, b);
    case "kana": return kanaHTML(b);
    case "alike": return alikeHTML(b);
    case "table2": return table2HTML(b);
    case "word": return miniWord(p, b).replace(/^<li/, "<div").replace(/<\/li>$/, "</div>");
    case "img": return safePath(b.f) ? `<figure><button class="slide" data-act="zoom" aria-label="放大图片"><img data-img="${esc(b.f)}" alt="${esc(b.alt || "插图")}" width="${Number(b.w) || 4}" height="${Number(b.h) || 3}"></button></figure>` : "";
    default: return b?.rich ? `<p class="hnote">${mixHTML(noBullet(b.rich))}${check(b)}</p>` : "";
  }
}
// 说明行里的“意思 / 特点 / 接续”做成小标签
function noteRow(p, b) {
  const rich = noBullet(b.rich);
  const head = Array.isArray(rich) && typeof rich[0] === "string" ? rich[0].match(/^\s*([^:：\s]{2,5})[:：]\s*/) : null;
  if (!head) return `<div class="nrow plain">${blockHTML(p, b)}</div>`;
  return `<div class="nrow"><span class="nk">${esc(head[1])}</span><span class="nv">${mixHTML([rich[0].slice(head[0].length), ...rich.slice(1)])}${check(b)}</span></div>`;
}
export function gramHTML(p, g) {
  const part = (c, sub) => {
    const notes = c.items.filter((x) => x.t === "note"), rest = c.items.filter((x) => x.t !== "note");
    const extra = notes.flatMap((n) => [...(n.examples || []), ...(n.words || [])]);
    return `${sub && c.name ? `<h3 class="gsub">${mixHTML(c.name)}${check(c)}</h3>` : ""}
      ${notes.length ? `<div class="gnotes">${notes.map((n) => noteRow(p, n)).join("")}</div>` : ""}
      ${rest.length || extra.length ? `<div class="gex">${[...extra, ...rest].map((x) => blockHTML(p, x)).join("")}</div>` : ""}`;
  };
  return `${g.name ? `<h2 class="gname">${g.n != null ? `<span class="no">${esc(g.n)}</span>` : ""}<span>${mixHTML(g.name)}${check(g)}</span></h2>` : ""}${part(g)}${g.more.map((c) => part(c, true)).join("")}`;
}
// 发音篇：假名表、写法、说明。连着的几张图排在一行
export function leadHTML(p) {
  let out = "", figs = "";
  for (const b of [...p.content.lead, null]) {
    if (b?.t === "img") { figs += blockHTML(p, b); continue; }
    if (figs) { out += `<div class="lfigs">${figs}</div>`; figs = ""; }
    if (b) out += blockHTML(p, b);
  }
  return out;
}
export function textBodyHTML(p) {
  return p.content.text.map((b) => blockHTML(p, b)).join("");
}
// 老师这一段在讲什么：单词讲解放单词，语法讲解放语法，课文讲解放课文
export function teachingHTML(p, lesson) {
  const words = () => (p.words.length ? `<div class="wgrid ${hide()}">${p.content.words.map((b) => (b.t === "word" ? wordCardHTML(p, b) : blockHTML(p, b))).join("")}</div>` : "");
  const gram = () => (p.points.length ? p.points.map((g) => `<section class="gpoint ${hide()}">${gramHTML(p, g)}</section>`).join("") : "");
  const text = () => (p.content.text.length ? `<div class="reading ${hide()}">${textBodyHTML(p)}</div>` : "");
  if (p.content.lead.length) return `<div class="lead">${leadHTML(p)}</div>${p.words.length ? `<h3 class="leadwords">单词</h3><div class="wgrid ${hide()}">${p.words.map((b) => wordCardHTML(p, b)).join("")}</div>` : ""}`;
  const by = { 单词: [words], 语法: [gram], 课文: [text] }[lesson?.kind] || [words, gram, text];
  const html = by.map((f) => f()).join("");
  return html || `<div class="empty"><span class="orb">${I.ear}</span><p>这一段只有声音，没有文字</p><p class="muted">直接听就行。</p></div>`;
}
