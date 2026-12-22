// 从朗读版里切出准确的一小段、生成静音，拼成 WAV（纯函数）
export function toWav(chunks, rate) {
  const n = chunks.reduce((s, c) => s + c.length, 0);
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE");
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, n * 2, true);
  let o = 44;
  for (const c of chunks) for (let i = 0; i < c.length; i++, o += 2) v.setInt16(o, Math.round(Math.max(-1, Math.min(1, c[i])) * 32767), true);
  return buf;
}
export const silence = (sec, rate) => new Float32Array(Math.max(1, Math.round(sec * rate)));
export function cut(samples, rate, s, e) {
  const a = Math.max(0, Math.round(s * rate)), b = Math.min(samples.length, Math.round(e * rate));
  const out = samples.slice(a, Math.max(a, b));
  const fade = Math.min(Math.round(rate * 0.008), out.length >> 1); // 两头淡入淡出，避免“咔”声
  for (let i = 0; i < fade; i++) { out[i] *= i / fade; out[out.length - 1 - i] *= i / fade; }
  return out;
}
