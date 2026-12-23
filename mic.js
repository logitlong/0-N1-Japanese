// 录音：点一下开始，再点一下结束，交给本机识别成文字；声音不保存
import { api } from "./api.js";
import { ai } from "./store.js";
import * as pl from "./player.js";
import { $, clock } from "./ui.js";

let mic = null; // { mr, stream, t, dropped }
let turn = 0; // 等浏览器给麦克风的时候又点了一下，或者走开了：前面那次作废
export const recording = () => !!mic;
export function micOff(drop) {
  turn++;
  if (!mic) return;
  const m = mic; mic = null; clearInterval(m.t);
  if (drop) { m.mr.ondataavailable = m.mr.onstop = null; m.dropped(); }
  if (m.mr.state !== "inactive") m.mr.stop();
  m.stream.getTracks().forEach((t) => t.stop());
}
// state("rec" | "stt")：到哪一步了；done(文字)；fail(说明)；dropped()：不要了
export async function micOn({ lang = "ja", state, done, fail, dropped }) {
  if (pl.playing()) pl.pause(); // 别把正在放的声音录进去
  const me = ++turn;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { return me === turn && fail(e.name === "NotAllowedError" ? "浏览器没有允许用麦克风。在地址栏左边打开，或者直接打字。" : "找不到麦克风，可以直接打字。"); }
  if (me !== turn || mic) return stream.getTracks().forEach((t) => t.stop());
  fetch(`${ai.base}/api/stt/warm`, { method: "POST" }).catch(() => {});
  const mr = new MediaRecorder(stream), chunks = [], from = Date.now();
  mr.ondataavailable = (e) => chunks.push(e.data);
  mr.onstop = async () => {
    state("stt");
    try {
      const { text } = await api(`/api/stt?lang=${lang}`, new Blob(chunks, { type: mr.mimeType }), mr.mimeType || "audio/webm");
      if (text.trim()) done(text.trim()); else fail("没听到声音，再试一次。");
    } catch (e) { fail(e.message); }
  };
  mic = { mr, stream, dropped, t: setInterval(() => { const s = (Date.now() - from) / 1000, el = $("#mictime"); if (el) el.textContent = clock(s); if (s > 120) micOff(); }, 250) };
  state("rec"); mr.start();
}
