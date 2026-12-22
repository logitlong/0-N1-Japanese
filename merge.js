// 学习记录的合并（纯函数，不碰浏览器和网络；规则见 设计.md）
// pos、cards、use、quiz、wrong 按 at 取新的；heard 取并集；days 每台设备一格，取较大值，显示时相加。

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const obj = (v) => (isObj(v) ? v : {});
const num = (v) => (Number.isFinite(v) ? v : 0);

// 键排好序再序列化：比较两份记录是否相同，也用来在时间戳相同时做固定的取舍
export function canon(v) {
  return JSON.stringify(v, (k, x) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x));
}

export function normalize(s) {
  const o = obj(s);
  return { ...o, v: 1, pos: obj(o.pos), heard: obj(o.heard), cards: obj(o.cards), days: obj(o.days), use: obj(o.use), quiz: obj(o.quiz), wrong: obj(o.wrong) };
}

const keys = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();

function newer(x, y) {
  if (!isObj(x)) return y;
  if (!isObj(y)) return x;
  if (num(x.at) !== num(y.at)) return num(x.at) > num(y.at) ? x : y;
  return canon(x) >= canon(y) ? x : y;
}

export function merge(a, b) {
  const x = normalize(a), y = normalize(b);
  const out = { ...x, ...y, v: 1, pos: {}, heard: {}, cards: {}, days: {}, use: {}, quiz: {}, wrong: {} };
  for (const f of ["pos", "cards", "use", "quiz", "wrong"]) {
    for (const k of keys(x[f], y[f])) {
      const w = newer(x[f][k], y[f][k]);
      if (isObj(w)) out[f][k] = { ...w };
    }
  }
  for (const k of keys(x.heard, y.heard)) {
    const p = obj(x.heard[k]), q = obj(y.heard[k]);
    out.heard[k] = {};
    for (const part of keys(p, q)) out.heard[k][part] = p[part] && q[part] ? Math.min(p[part], q[part]) : p[part] || q[part];
  }
  for (const d of keys(x.days, y.days)) {
    const p = obj(x.days[d]), q = obj(y.days[d]);
    out.days[d] = {};
    for (const dev of keys(p, q)) {
      out.days[d][dev] = { sec: Math.max(num(p[dev]?.sec), num(q[dev]?.sec)), n: Math.max(num(p[dev]?.n), num(q[dev]?.n)) };
    }
  }
  return out;
}

// now 里比 base 多出来的、改过的那几条（关页面时只发这些）
export function changes(base, now) {
  const x = normalize(base), y = normalize(now), out = normalize(null);
  for (const f of ["pos", "cards", "use", "quiz", "wrong", "heard", "days"])
    for (const k of Object.keys(y[f])) if (canon(x[f][k]) !== canon(y[f][k])) out[f][k] = y[f][k];
  return out;
}

// 新记录的时间戳：至少比本机已经见过的那条晚 1 毫秒。
// 这样即使别的设备时钟偏快，本机同步到它以后的新操作仍然算“更新”。
export const stamp = (seenAt, now = Date.now()) => Math.max(now, num(seenAt) + 1);

export const latestPosAt = (s) => Math.max(0, ...Object.values(obj(s?.pos)).map((p) => num(p?.at)));

// 一次完整同步：读远端 → 与本机合并 → 写回；写入冲突就重读重来。
// io = { pull(): Promise<{sha, state}>, push(sha, state): Promise<"ok"|"conflict">, get(), set(state) }
export async function syncOnce(io, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const { sha, state } = await io.pull();
    const merged = state ? merge(io.get(), state) : normalize(io.get());
    io.set(merged);
    if (state && canon(merged) === canon(normalize(state))) return "same";
    if (!state && ["pos", "heard", "cards", "days", "use", "quiz", "wrong"].every((k) => !Object.keys(merged[k]).length)) return "same";
    if ((await io.push(sha, merged)) === "ok") return "pushed";
  }
  throw new Error("同步冲突，稍后会再试");
}
