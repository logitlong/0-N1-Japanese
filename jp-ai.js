/* =====================================================================
   日语学习 · 共用 AI 选择器（网页端）
   照随口说右上角那个做的：点开选 Claude / Gemini / GPT（项目支持才有）→ 模型 → 思考强度（低/中/高…），
   选完存到本项目服务器（POST /api/ai），之后这个项目所有 AI 功能都用它。
   用法：页面里放一个 <span data-jp-ai></span>，就会自动变成选择按钮。
     可选属性：data-base="接口前缀"   data-desc="这里选的 AI 用在哪些功能（一句话）"
   React 等动态页面：window.jpAi.mount(元素, { base, desc })
   选完会在 window 上发 "jp-ai-change" 事件（detail = { provider, model, effort }）。
   这份文件由 共用UI/同步.py 写进各项目页面，别在项目里手改。
   ===================================================================== */
(function () {
  if (window.jpAi) return;
  const EFF = { "": "自动（按功能）", low: "低 · 最快", medium: "中", high: "高", xhigh: "很高", max: "最高 · 最慢最仔细" };
  const EFF_SHORT = { low: "低", medium: "中", high: "高", xhigh: "很高", max: "最高" };
  const NAME = { claude: "Claude", gemini: "Gemini", gpt: "GPT" };
  const FROM = { claude: "Claude 用本机 Claude Code 的登录。", gemini: "Gemini 用 Gemini App 自带的 Antigravity（agy），登录的是你的 Google 账号。", gpt: "GPT 用 ChatGPT App 自带的 Codex，登录的是你的 ChatGPT 账号。能选哪些由账号决定。" };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let toastEl;
  const toast = (t) => {
    if (!toastEl) { toastEl = document.createElement("div"); toastEl.className = "jpai-toast"; document.body.appendChild(toastEl); }
    toastEl.textContent = t; toastEl.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.classList.remove("show"), 2600);
  };

  function mount(host, opts = {}) {
    if (!host || host.dataset.jpAiMounted) return;
    host.dataset.jpAiMounted = "1";
    const base = opts.base ?? host.dataset.base ?? "";
    const desc = opts.desc ?? host.dataset.desc ?? "这个项目里所有用到 AI 的功能，都用这里选的 AI。";
    host.classList.add("jpai");
    host.innerHTML = `<button type="button" class="jpai-btn u-raw" title="切换 AI、模型、思考强度"><span class="jpai-dot"></span><span class="jpai-name">AI</span><span class="jpai-caret">▾</span></button><div class="jpai-pop" hidden></div>`;
    const btn = host.querySelector(".jpai-btn"), pop = host.querySelector(".jpai-pop");
    let cur = { provider: "claude", model: "", effort: "" }, opt = null;

    const api = async (p, body) => {
      const r = await fetch(base + p, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
      if (!r.ok) throw new Error("服务器没有返回 AI 设置（" + r.status + "）");
      return r.json();
    };
    const models = () => opt?.models?.[cur.provider] || [];
    const curModel = () => models().find((m) => m.id === cur.model);
    // 模型名：claude-opus-5-6 → Opus 5.6
    const nice = (id) => models().find((m) => m.id === id || m.real === id)?.name || String(id).replace(/^claude-/, "").replace(/-(\d+)-(\d+)$/, " $1.$2").replace(/^\w/, (c) => c.toUpperCase());
    const effortsFor = () => (curModel()?.efforts?.length ? curModel().efforts : ["low", "medium", "high", "xhigh", "max"]);

    function renderBtn() {
      btn.className = "jpai-btn u-raw " + cur.provider;
      const m = curModel();
      const mn = cur.model ? (m?.name || (cur.provider === "claude" ? nice(cur.model) : cur.model.replace(/^(gemini|gpt)-latest-/, ""))).replace(/^Gemini \d+ /, "").replace(/（.*）/, "") : "自动";
      // 分成两截：窄屏上项目可以用样式把后一截藏起来
      const el = host.querySelector(".jpai-name"), more = document.createElement("span");
      more.className = "jpai-more"; more.textContent = " · " + mn + (cur.effort ? " · " + EFF_SHORT[cur.effort] : "");
      el.replaceChildren(NAME[cur.provider], more);
    }
    function renderPop() {
      const st = opt?.status || {}, provs = opt?.providers || ["claude", "gemini"], ms = models();
      const note = opt?.notes?.[cur.provider];
      const optHTML = (m) => `<option value="${esc(m.id)}"${m.id === cur.model ? " selected" : ""}>${esc(m.name)}${m.desc ? " — " + esc(m.desc) : ""}</option>`;
      const group = (label, list) => (list.length ? `<optgroup label="${label}">${list.map(optHTML).join("")}</optgroup>` : "");
      const old = ms.filter((m) => !m.latest);
      if (opt && cur.model && !curModel()) old.push({ id: cur.model, name: nice(cur.model) }); // 以前选过、现在列表里没有的
      const tops = ms.filter((m) => m.latest).map((m) => m.name.replace(/ /g, "\u00a0")), used = opt?.used?.[cur.provider];
      const now = [tops.length ? "现在最新：" + esc(tops.join(" · ")) : "", used ? `上次回答用的是 ${esc(nice(used.id))}（${new Date(used.at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}）` : ""].filter(Boolean).join("<br>");
      pop.innerHTML = `<div class="jpai-desc">${esc(desc)} 都走本机登录的套餐额度，不用 API Key。</div>
        ${["claude", "gemini", ...(provs.includes("gpt") ? ["gpt"] : [])].map((k) => {
          const can = provs.includes(k);
          const s = !opt ? `<span class="jpai-spin"></span>` : !can ? `<span class="jpai-off">这里用不了</span>` : st[k]?.ok ? `<span class="jpai-ok">● 已登录</span>` : `<span class="jpai-bad">● ${esc(st[k]?.detail || "未登录")}</span>`;
          return `<button type="button" class="jpai-opt u-raw ${k}${cur.provider === k ? " on" : ""}" data-prov="${k}"${can ? "" : " disabled"}><span class="jpai-dot"></span>${NAME[k]}<small>${s}</small></button>`;
        }).join("")}
        ${opt?.notes?.all ? `<div class="jpai-note">${esc(opt.notes.all)}</div>` : ""}
        <label class="jpai-lbl">模型</label>
        <select class="jpai-model">${optHTML({ id: "", name: "自动（按功能）", desc: "每个功能用调好的模型，永远是最新版" })}${group("总是最新版", ms.filter((m) => m.latest))}${group("固定用旧版", old)}${!opt ? `<option>读取中…</option>` : ""}</select>
        ${now ? `<div class="jpai-now">${now}</div>` : ""}
        <label class="jpai-lbl">思考强度</label>
        <div class="jpai-eff">${["", ...effortsFor()].map((e) => `<button type="button" class="u-raw${(cur.effort || "") === e ? " on" : ""}" data-eff="${e}" title="${esc(EFF[e] || e)}">${e ? EFF_SHORT[e] : "自动"}</button>`).join("")}</div>
        <div class="jpai-foot">${note ? esc(note) + "<br>" : ""}${FROM[cur.provider]}${cur.model ? `<br><code>${esc(curModel()?.real || cur.model)}</code>` : ""}</div>`;
      pop.querySelectorAll("[data-prov]").forEach((b) => (b.onclick = () => { if (b.dataset.prov !== cur.provider) save({ provider: b.dataset.prov, model: "", effort: cur.effort }); }));
      pop.querySelector(".jpai-model").onchange = (e) => save({ ...cur, model: e.target.value });
      pop.querySelectorAll("[data-eff]").forEach((b) => (b.onclick = () => save({ ...cur, effort: b.dataset.eff })));
    }
    async function save(next) {
      try {
        cur = await api("/api/ai", next); renderBtn(); renderPop();
        toast(`接下来用 ${NAME[cur.provider]}${cur.model ? " · " + (curModel()?.name || cur.model) : ""}${cur.effort ? " · 思考强度" + EFF_SHORT[cur.effort] : ""}`);
        window.dispatchEvent(new CustomEvent("jp-ai-change", { detail: { ...cur } }));
      } catch (e) { toast(e.message); }
    }
    btn.onclick = (e) => {
      e.stopPropagation();
      pop.hidden = !pop.hidden;
      if (!pop.hidden) { renderPop(); api("/api/ai/options").then((o) => { opt = o; renderPop(); renderBtn(); }).catch(() => {}); }
    };
    pop.addEventListener("click", (e) => e.stopPropagation());
    document.addEventListener("click", () => (pop.hidden = true));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") pop.hidden = true; });
    api("/api/ai").then((a) => { cur = a; renderBtn(); }).catch(() => { host.querySelector(".jpai-name").textContent = "AI 未连接"; });
    // 后台把选项也读好，按钮上能显示模型的正式名字
    setTimeout(() => api("/api/ai/options").then((o) => { opt = o; renderBtn(); }).catch(() => {}), 1500);
  }

  window.jpAi = { mount };
  const scan = () => document.querySelectorAll("[data-jp-ai]:not([data-jp-ai-mounted])").forEach((el) => mount(el));
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan); else scan();
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
})();
