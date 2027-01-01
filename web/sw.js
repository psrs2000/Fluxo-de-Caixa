// Service worker: guarda o app no aparelho para funcionar sem internet.
// AO PUBLICAR MUDANÇAS NO APP, AUMENTE A VERSÃO abaixo — é assim que os
// aparelhos percebem que há versão nova.
const VERSAO = "fluxo-web-0.8.2";

const ARQUIVOS = [
  "./", "index.html", "privacidade.html", "manifest.webmanifest", "css/app.css",
  "js/app.js", "js/db.js", "js/dados.js", "js/desfazer.js", "js/pivot.js", "js/dashboard.js", "js/medias.js",
  "js/categorias.js", "js/arquivo.js", "js/config.js", "js/senha.js", "js/backup.js", "js/boasvindas.js",
  "js/nuvem.js", "js/nuvem-erros.js", "js/gdrive.js", "js/onedrive.js", "js/computador.js", "js/juntar.js", "js/cripto.js", "js/cofre.js",
  "js/protecao.js", "js/mostrar.js", "js/ui.js", "js/util.js",
  "vendor/sql-wasm.js", "vendor/sql-wasm.wasm", "vendor/xlsx.full.min.js", "modelo_importacao.xlsx",
  "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png",
];

self.addEventListener("install", (ev) => {
  ev.waitUntil(
    caches.open(VERSAO)
      // "reload": busca no servidor, não no cache do navegador
      .then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  ev.respondWith(
    caches.match(req, { ignoreSearch: true }).then((salvo) => salvo || fetch(req).catch(() =>
      req.mode === "navigate" ? caches.match("index.html") : Response.error())),
  );
});
