// Faz o app abrir sem internet. Os registros não passam por aqui: ficam no navegador.
// Abre pela cópia guardada e busca a versão nova em segundo plano, para a próxima abertura.
const CACHE = 'rodacusto-v2';
const ARQUIVOS = ['./', 'index.html', 'estilo.css', 'manifest.webmanifest', 'js/nucleo.js', 'js/armazem.js', 'js/fuelio.js', 'js/graficos.js', 'js/lancar.js', 'js/app.js', 'icones/icone-192.png', 'icones/icone-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith('rodacusto-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.endsWith('/dados/dados.js')) { // só existe no PC
    e.respondWith(fetch(e.request).then((r) => (r.ok ? r : Promise.reject())).catch(() => new Response('', { headers: { 'Content-Type': 'text/javascript' } })));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const chave = e.request.mode === 'navigate' ? 'index.html' : e.request;
    const guardado = await c.match(chave);
    const rede = fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) c.put(chave, r.clone()); return r; });
    if (guardado) { e.waitUntil(rede.catch(() => {})); return guardado; }
    return rede;
  }));
});
