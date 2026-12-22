// 带注音和重点色的文字 → HTML（纯函数，所有文字都转义）
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// 一个汉字头上放得下两个假名。放不下的（京 きょう、東 ひがし）跟旁边那个汉字合成一组，免得“京 都”中间撑开一道缝
const isRuby = (x) => Array.isArray(x) && x.length === 2 && typeof x[0] === "string" && typeof x[1] === "string";
const room = (x) => [...x[0]].length * 2 - [...x[1]].length;
export function groupRuby(list) {
  const out = [...list];
  for (let i = 0; i < out.length; i++) {
    if (!isRuby(out[i]) || room(out[i]) >= 0) continue;
    const a = isRuby(out[i - 1]) && !out[i - 1].grouped ? room(out[i - 1]) : -Infinity, b = isRuby(out[i + 1]) ? room(out[i + 1]) : -Infinity;
    if (a === -Infinity && b === -Infinity) continue;
    const at = b >= a ? i : i - 1, g = [out[at][0] + out[at + 1][0], out[at][1] + out[at + 1][1]];
    g.grouped = true; out.splice(at, 2, g); i = at;
  }
  return out;
}

// 假名比汉字宽、又在一行开头的（訪れる），汉字会往右缩一点；标上 lead1～3，标题里用它拉回来
const rubyHTML = (x, first) => `<ruby${first && room(x) < 0 ? ` class="lead${Math.min(3, -room(x))}"` : ""}>${esc(x[0])}<rt>${esc(x[1])}</rt></ruby>`;

export function richHTML(rich, depth = 0) {
  if (rich == null || depth > 6) return "";
  if (typeof rich === "string") return esc(rich);
  if (!Array.isArray(rich)) return "";
  return groupRuby(rich).map((x, i) => {
    if (typeof x === "string") return esc(x);
    if (Array.isArray(x)) return rubyHTML(x, !i && !depth);
    if (x && Array.isArray(x.r)) {
      const cls = [], hex = typeof x.c === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(x.c) ? x.c : "";
      if (x.c === "red") cls.push("c-red");
      else if (x.c === "blue") cls.push("c-blue");
      else if (hex) cls.push("c-hex");
      if (x.u) cls.push("wavy");
      return `<span class="${cls.join(" ")}"${hex ? ` data-hex="${hex}"` : ""}>${richHTML(x.r, depth + 1)}</span>`;
    }
    return "";
  }).join("");
}

// 声调：在假名上面画高低线。拗音的小字跟前一个假名算一拍
const SMALL = "ゃゅょぁぃぅぇぉャュョァィゥェォヮゎ";
export const morae = (k) => { const out = []; for (const ch of String(k)) { if (SMALL.includes(ch) && out.length) out[out.length - 1] += ch; else out.push(ch); } return out; };
// “しみる/しみる”是同一个读音的几种写法，只留一个；“げんぞん/げんそん”是两个读音，都留着
export const readings = (kana) => [...new Set(String(kana || "").split(/[\/／]/).map((x) => x.trim()).filter(Boolean))];
export function pitchHTML(kana, accent, raw) {
  const all = readings(kana);
  if (all.length > 1 && !String(raw || "").includes("+")) return all.map((k) => pitchHTML(k, accent, raw)).join('<span class="psep">或</span>');
  kana = all.join("/");
  if (!kana) return "";
  // “0+4”这种是两段各有声调，分不清假名在哪里断开，只写数字不画线
  if (String(raw || "").includes("+")) return `<span class="kana" lang="ja">${esc(kana)}</span><span class="pnum">${esc(raw)}</span>`;
  const list = (Array.isArray(accent) ? accent : String(accent ?? "").split(/[\/／,、]/)).map((x) => parseInt(x, 10)).filter((n) => n >= 0);
  if (!list.length) return `<span class="kana" lang="ja">${esc(kana)}</span>`;
  return list.map((a) => {
    const m = morae(kana);
    const hi = m.map((_, i) => (a === 0 ? i > 0 : a === 1 ? i === 0 : i > 0 && i < a));
    const spans = m.map((x, i) => `<span class="${hi[i] ? "h" : "l"}${i > 0 && hi[i] && !hi[i - 1] ? " up" : ""}${a > 0 && i === a - 1 ? " dn" : ""}">${esc(x)}</span>`).join("");
    return `<span class="pitch" lang="ja">${spans}</span><span class="pnum" aria-label="声调 ${a} 型">${a}</span>`;
  }).join('<span class="psep">或</span>');
}

// 单词的声调，加上和讲义或词典不一样时的一句说明
export function pitchOf(b) {
  const h = pitchHTML(b.kana, b.accent, b.accentRaw);
  const note = b.accentWas ? `讲义写的是 ${b.accentWas}` : b.accentDict ? `词典标 ${b.accentDict}` : "";
  return h && note ? `${h}<small class="pnote" title="${b.accentWas ? "讲义的声调数字和词典、录音都对不上，已经改过来" : "录音念的和讲义一样，词典标的不同"}">${esc(note)}</small>` : h;
}

// 说明和中文栏里常常中日混排：按一段一段判断。有假名或注音的是日语（明朝体），其余按中文。
const KANA = /[ぁ-ゖァ-ヺ]/;
let jisSet;
const jis = () => {
  if (jisSet) return jisSet;
  jisSet = new Set();
  try {
    const d = new TextDecoder("shift_jis");
    for (let a = 0x88; a <= 0xea; a++) if (a <= 0x9f || a >= 0xe0) for (let b = 0x40; b <= 0xfc; b++) if (b !== 0x7f) jisSet.add(d.decode(new Uint8Array([a, b])));
  } catch {}
  return jisSet;
};
const PUNCT = /([\s　。、，,；;：:（）()「」『』“”"'/／・！？!?～〜【】+＋=＝→⇒….．\[\]]+)/;
// 返回 [[文字, 是否日语]]
export function langRuns(text) {
  const out = [];
  let pending = "";
  const add = (s, ja) => {
    if (pending) { s = pending + s; pending = ""; }
    const last = out.at(-1);
    if (last && last[1] === ja) last[0] += s; else out.push([s, ja]);
  };
  String(text).split(PUNCT).forEach((seg, i) => {
    if (!seg) return;
    if (i % 2) { // 标点跟前一段；开引号和“～”跟后一段
      const head = seg.match(/[～〜（(「『“【\[]*$/)[0], tail = seg.slice(0, seg.length - head.length);
      if (out.length) out.at(-1)[0] += tail; else pending += tail;
      pending += head; return;
    }
    if (!KANA.test(seg)) return add(seg, false);
    // 假名旁边夹着日语里没有的简体字，那几个字还是中文
    seg.split(/([\u3400-\u9fff]+)/).forEach((part) => {
      if (part) add(part, !(jis().size && /^[\u3400-\u9fff]+$/.test(part) && [...part].some((c) => !jis().has(c))));
    });
  });
  if (pending) { if (out.length) out.at(-1)[0] += pending; else out.push([pending, false]); }
  return out;
}
const textHTML = (s) => langRuns(s).map(([t, ja]) => (ja ? `<span lang="ja">${esc(t)}</span>` : esc(t))).join("");
export function mixHTML(rich, depth = 0) {
  if (rich == null || depth > 6) return "";
  if (typeof rich === "string") return textHTML(rich);
  if (!Array.isArray(rich)) return "";
  return groupRuby(rich).map((x, i) => {
    if (typeof x === "string") return textHTML(x);
    if (Array.isArray(x)) return `<span lang="ja">${rubyHTML(x, !i && !depth)}</span>`;
    if (x && Array.isArray(x.r)) return richHTML([{ ...x, r: [] }]).replace("></span>", () => `>${mixHTML(x.r, depth + 1)}</span>`);
    return "";
  }).join("");
}
