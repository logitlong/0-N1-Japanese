// 线上版访问私有仓库。fetch 由外面传进来，方便用假的来测。令牌只放在 Authorization 头里。
export class AppError extends Error { constructor(msg, code) { super(msg); this.code = code; } }
export const encPath = (p) => p.split("/").map(encodeURIComponent).join("/");

const b64enc = (s) => { const b = new TextEncoder().encode(s); let o = ""; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(o); };
const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

export function github({ token, repo }, fetchImpl) {
  if (!/^[A-Za-z0-9_-]+$/.test(token || "")) throw new AppError("令牌里有不该有的字符，请重新复制", "token");
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || "")) throw new AppError("仓库名应该写成 用户名/仓库名", "token");

  async function api(path, opts = {}) {
    let r;
    try {
      r = await fetchImpl(`https://api.github.com/repos/${repo}${path ? `/${path}` : ""}`, {
        method: opts.method, body: opts.body, signal: opts.signal, cache: "no-store", referrerPolicy: "no-referrer",
        headers: { Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", Accept: opts.accept || "application/vnd.github+json", ...(opts.body ? { "Content-Type": "application/json" } : {}) },
      });
    } catch (e) {
      if (e.name === "AbortError") throw e;
      throw new AppError("连不上网络", "offline");
    }
    if (r.status === 401) throw new AppError("令牌无效或已过期，请在「设置」里重新填写", "token");
    if ((r.status === 403 || r.status === 429) && r.headers.get("x-ratelimit-remaining") === "0") throw new AppError("GitHub 请求太频繁，过一会儿再试", "limit");
    return r;
  }

  return {
    async check() {
      const r = await api("");
      if (r.status === 404) throw new AppError("找不到仓库：仓库名写错了，或令牌没有选这个仓库", "token");
      if (!r.ok) throw new AppError(`GitHub 返回 ${r.status}`, "token");
      if (!(await r.json()).permissions?.push) throw new AppError("这个令牌只能读。请把 Contents 设成 Read and write", "token");
    },
    file: (path, signal) => api(`contents/${encPath(path)}?ref=main`, { accept: "application/vnd.github.raw+json", signal }),
    async pull() {
      const r = await api("contents/progress.json?ref=progress");
      if (r.status === 404) return { sha: null, state: null };
      if (!r.ok) throw new AppError(`读取学习记录失败（${r.status}）`);
      const j = await r.json();
      let text = j.content ? b64dec(j.content) : "";
      if (!text && j.size) {
        const b = await api(`git/blobs/${j.sha}`);
        if (!b.ok) throw new AppError(`读取学习记录失败（${b.status}）`);
        text = b64dec((await b.json()).content);
      }
      return { sha: j.sha, state: text ? JSON.parse(text) : null };
    },
    async push(sha, state) {
      const body = { message: "学习记录", content: b64enc(JSON.stringify(state)), branch: "progress" };
      if (sha) body.sha = sha;
      const r = await api("contents/progress.json", { method: "PUT", body: JSON.stringify(body) });
      if (r.status === 409 || r.status === 422) return "conflict";
      if (r.status === 404) throw new AppError("仓库里没有 progress 分支，记录暂时只存在这台设备上");
      if (!r.ok) throw new AppError(`上传学习记录失败（${r.status}）`);
      return "ok";
    },
  };
}
