// 只缓存网页自己的文件，没网时也能打开。线上版发布时，tools/deploy-app.sh 会把 shell-v 后面换成内容的指纹。课程内容不经过这里；发给 GitHub 的请求（含令牌）也不经过缓存。
const SCOPE = new URL("./", self.location).pathname;
const CACHE = `n1jp:shell-vfd15a2a1ea:${SCOPE}`; // 名字带冒号：同一网址下别的应用清缓存时不会清掉它
const FILES = ["./", "style.css", "lyrics.css", "use.css", "quiz.css", "notes.css", "mindmap.css", "net.css", "style-kana.css", "app.js", "jp-ai.js", "ui.js", "icons.js", "data.js", "render.js", "today.js", "courses.js", "unit.js", "kana.js", "kana-step.js", "words.js", "gram.js", "cards.js", "practice.js", "review.js", "record.js", "downloads.js", "lyrics.js", "lyric.js", "steps.js", "use.js", "use-core.js", "quiz.js", "quiz-core.js", "notes.js", "notes-core.js", "mindmap.js", "mindmap-core.js", "net.js", "net-core.js", "net-data.js", "api.js", "mic.js", "store.js", "player.js", "content.js", "merge.js", "srs.js", "rich.js", "wav.js", "github.js", "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];

const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(self.location.hostname);

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "no-cache" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith("n1jp:shell-") && n.endsWith(`:${SCOPE}`) && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()),
));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  const rel = url.pathname.slice(SCOPE.length);
  const name = rel === "" || rel === "index.html" ? "./" : rel;
  if (!FILES.includes(name)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // 线上版：先用存着的，信号差也不用等；整套文件在 install 时一起换，不会新旧混着用
    if (!LOCAL) { const hit = await cache.match(name, { ignoreVary: true }); if (hit) return hit; }
    // 本机版：先用网络（改了马上生效），3 秒没回应才用缓存
    try {
      const r = await fetch(e.request.url, { cache: "no-cache", signal: AbortSignal.timeout(3000) });
      if (r.ok) await cache.put(name, r.clone());
      return r;
    } catch {
      return (await cache.match(name, { ignoreVary: true })) || Response.error();
    }
  })());
});
