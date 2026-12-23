// 问本机服务要东西（线上版在电脑上时，是这台电脑的服务）
import { LOCAL, ai, lostAI } from "./store.js";
export async function api(path, body, type) {
  let r;
  try { r = await fetch(ai.base + path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": type || "application/json" }, body: type ? body : JSON.stringify(body) }); }
  catch { lostAI(); throw new Error(LOCAL ? "本机的服务没有回应" : "连不上这台电脑上的 AI"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `出错了（${r.status}）`);
  return j;
}
