// 把一篇里几课的原始内容拆开、合并成 课文 / 单词 / 语法 三份（纯函数）
export const plain = (rich) => (typeof rich === "string" ? rich : Array.isArray(rich) ? rich.map((x) => (typeof x === "string" ? x : Array.isArray(x) ? x[0] ?? "" : plain(x?.r))).join("") : "");

const sectionOf = (name) => (/单词|生词|词汇/.test(name) ? "words" : /语法|句型|文法/.test(name) ? "gram" : /课文|会话|本文|短文/.test(name) ? "text" : "");

// 和讲义脚本一样的算法：日语纯文字去掉空白后 sha1 的前 8 位（课文分句没有现成的 key 时用）
export function sha1(text) {
  const b = new TextEncoder().encode(text), n = (((b.length + 8) >> 6) + 1) * 16, w = new Int32Array(n);
  b.forEach((x, i) => { w[i >> 2] |= x << (24 - (i % 4) * 8); });
  w[b.length >> 2] |= 0x80 << (24 - (b.length % 4) * 8);
  w[n - 1] = b.length * 8;
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0], rol = (x, k) => (x << k) | (x >>> (32 - k)), m = new Int32Array(80);
  for (let o = 0; o < n; o += 16) {
    let [a, c, d, e, f] = h;
    for (let i = 0; i < 80; i++) {
      m[i] = i < 16 ? w[o + i] : rol(m[i - 3] ^ m[i - 8] ^ m[i - 14] ^ m[i - 16], 1);
      const [g, k] = i < 20 ? [(c & d) | (~c & e), 0x5a827999] : i < 40 ? [c ^ d ^ e, 0x6ed9eba1] : i < 60 ? [(c & d) | (c & e) | (d & e), 0x8f1bbcdc] : [c ^ d ^ e, 0xca62c1d6];
      const t = (rol(a, 5) + g + f + k + m[i]) | 0;
      f = e; e = d; d = rol(c, 30); c = a; a = t;
    }
    [a, c, d, e, f].forEach((x, i) => { h[i] = (h[i] + x) | 0; });
  }
  return h.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
export const keyOf = (rich) => sha1(plain(rich).replace(/\s/g, "")).slice(0, 8);

// 例句后面缩进列出的词跟着例句走
function groupItems(blocks) {
  const out = [];
  for (const b of blocks || []) {
    const last = out.at(-1);
    if (b?.t === "word" && last?.t === "ex") (last.words ||= []).push(b);
    else if (b?.t) out.push({ ...b });
  }
  return out;
}

// 这个标题后面（中间只隔着别的小标题）就是课文
function beforeText(blocks, i) {
  let j = i + 1;
  while (blocks[j]?.t === "h" && !sectionOf(plain(blocks[j].rich))) j++;
  return blocks[j]?.t === "text";
}

// 一课 → { text, words, gram }；每个块记下它来自哪一课（lesson）
export function splitLesson(lesson, handout) {
  const out = { text: [], words: [], gram: [] };
  let section = lesson.kind === "单词" ? "words" : lesson.kind === "语法" ? "gram" : "text";
  let card = null, host = null; // host：可以挂说明和例句的上一个词或例句
  const tag = (b) => ({ ...b, lesson: lesson.id });
  const looseCard = (name) => { card = { name, items: [], lesson: lesson.id }; out.gram.push(card); return card; };
  const blocks = handout?.blocks || [];
  for (let i = 0; i < blocks.length; i++) {
    const raw = blocks[i];
    if (!raw?.t) continue;
    const b = tag(raw);
    if (b.t === "h" && b.level === 1) continue; // 每课开头重复的大标题
    // 课文的题目和副题
    if (b.t === "h" && !sectionOf(plain(b.rich)) && beforeText(blocks, i)) { section = "text"; out.text.push(b); card = host = null; continue; }
    if (b.t === "h") {
      const s = sectionOf(plain(b.rich));
      if (s) { section = s; card = host = null; continue; }
      host = null;
      if (section === "gram") looseCard(b.rich); else out[section].push(b);
    } else if (b.t === "gram") {
      section = "gram"; card = host = null;
      out.gram.push({ n: b.n, name: b.name, review: b.review, lesson: lesson.id, items: groupItems(b.items).map(tag) });
    } else if (b.t === "text") {
      section = "text"; out.text.push(b); card = host = null;
    } else if (section === "gram") {
      const c = card || looseCard(null);
      const last = c.items.at(-1);
      if (b.t === "word" && last?.t === "ex") (last.words ||= []).push(b); else c.items.push(b);
    } else if (b.t === "word") {
      if (host?.t === "ex" && ((b.depth || 0) > 0 || (b.of && b.of === host.key))) (host.words ||= []).push(b);
      else { out.words.push(b); host = b; section = "words"; }
    } else if (b.t === "ex") {
      if (host?.t === "word" || host?.under) (host.under ? host.under : host).examples = [...((host.under || host).examples || []), b];
      else { out[section].push(b); host = b; }
      if (host?.t === "word") host = { t: "ex", under: host, words: null };
    } else if (b.t === "img") {
      out[section].push(b);
    } else { // note、p 和认不出的：挂在前一个词或例句下面
      const target = host?.under || host;
      if (target) (target.notes ||= []).push(b); else out[section].push(b);
    }
  }
  return out;
}

// units: [{ lesson, handout }]，按目录顺序
export function mergeUnit(units) {
  const parts = units.map(({ lesson, handout }) => ({ lesson, handout, ...splitLesson(lesson, handout) }));
  const prefer = (kind) => [...parts].sort((a, b) => (b.lesson.kind === kind) - (a.lesson.kind === kind));
  const text = prefer("课文").find((p) => p.text.some((b) => b.t === "text" || b.t === "ex"))?.text || prefer("课文").find((p) => p.text.length)?.text || [];
  const unique = (kind, field, idOf) => {
    const seen = new Set(), out = [];
    for (const p of prefer(kind)) {
      const mine = [];
      for (const x of p[field]) {
        const id = idOf(x);
        if (id && seen.has(id)) continue; // 只去掉别的课里已经有的；同一课里的全部保留
        if (id) mine.push(id);
        out.push(x);
      }
      mine.forEach((id) => seen.add(id));
    }
    return out;
  };
  // 别的课里的小标题不重复带过来
  // 别的课里课文旁边的插图也带上
  const have = new Set(text.filter((b) => b.t === "img").map((b) => b.f));
  const images = parts.flatMap((p) => p.text).filter((b) => b.t === "img" && !have.has(b.f) && have.add(b.f));
  const words = unique("单词", "words", (b) => (b.t === "word" ? `w:${plain(b.rich)}|${plain(b.zh)}|${plain(b.mem)}` : b.t === "h" ? `h:${plain(b.rich)}` : ""));
  const gram = unique("语法", "gram", (g) => (g.name ? `${plain(g.name)}|${g.items.map((x) => plain(x.rich)).join("")}` : "")).filter((g) => g.name || g.items.length);
  return { text: [...text, ...images], words, gram, fromAudio: units.some((u) => u.handout?.from === "audio") };
}

// 文字 → 原声：先找同一课的练习，再找同一篇别的课
export function clipFinder(drillsByLesson, ids) {
  const all = new Map();
  for (const id of ids) for (const d of drillsByLesson.get(id) || []) all.set(d.id, d);
  return (block) => {
    if (!block?.key) return null;
    for (const id of [block.lesson, ...ids]) { const d = all.get(`${id}-${block.key}`); if (d) return d; }
    return null;
  };
}
