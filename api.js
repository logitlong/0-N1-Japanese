// 问本机服务要东西
export async function api(path, body, type) {
  let r;
  try { r = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": type || "application/json" }, body: type ? body : JSON.stringify(body) }); }
  catch { throw new Error("本机的服务没有回应"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `出错了（${r.status}）`);
  return j;
}
