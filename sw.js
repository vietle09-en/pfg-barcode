// Service worker: cho app mở được cả khi mạng yếu. Mỗi lần sửa app, tăng số VERSION.
const VERSION = "pfg-v10";
const FILES = ["./", "index.html", "app.js", "app.css", "config.js", "zxing-reader.js", "zxing_reader.wasm", "scan-worker.js", "xlsx-lite.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Ưu tiên mạng (luôn lấy bản mới nhất), mất mạng thì dùng bản đã lưu.
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // không chặn Google Sheets
  e.respondWith(
    fetch(e.request).then(r => {
      // chỉ lưu bản tải về thành công, cùng nguồn (không lưu trang lỗi/chuyển hướng lạ)
      if (r.ok && r.type === "basic") { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, {ignoreSearch: true}))
  );
});
