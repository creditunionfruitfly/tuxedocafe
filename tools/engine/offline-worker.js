/* global self, caches */
// Each generated worker knows the exact bytes of its own version. A failed
// installation leaves the last complete worker and its cache in control.
const files = new Map(/* FILES */[]);
const scope = self.registration.scope;
const prefix = 'tuxedo-offline:' + scope;
const name = prefix + files.get('version.json');
const url = path => new URL(path, scope).href;
const tell = async state => {
  for (const page of await self.clients.matchAll({ includeUncontrolled:true })) {
    if (page.url.startsWith(scope)) page.postMessage({ cafeOffline:state, version:files.get('version.json') });
  }
};
async function stage() {
  const cache = await caches.open(name);
  const pending = [...files];
  let failed;
  async function download() {
    while (pending.length && !failed) {
      const [path, hash] = pending.pop();
      if (await cache.match(url(path))) continue;
      const source = new URL(path, scope);
      if (path.startsWith('assets/')) source.searchParams.set('v', hash.slice(0, 12));
      try {
        const response = await fetch(source, { cache:'no-cache' });
        if (!response.ok) throw Error('Download interrupted');
        const bytes = await response.clone().arrayBuffer();
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        if (digest.toHex ? digest.toHex() !== hash : [...digest].map(n => n.toString(16).padStart(2,'0')).join('') !== hash) {
          throw Error('Update in progress');
        }
        await cache.put(url(path), response);
      } catch (error) { failed = error; }
    }
  }
  await Promise.all([download(),download(),download()]);
  if (failed) throw failed;
  await self.skipWaiting();
}
self.addEventListener('install', event => event.waitUntil(stage().catch(async error => {
  await tell(error.name === 'QuotaExceededError' ? 'storage' : 'paused');
  throw error;
})));
self.addEventListener('activate', event => event.waitUntil((async () => {
  await self.clients.claim();
  for (const old of await caches.keys()) if (old.startsWith(prefix) && old !== name) await caches.delete(old);
  await tell('ready');
})()));
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return;
  const u = new URL(req.url);
  const path = u.href.slice(scope.length).split('?')[0] || 'index.html';
  // Exact allowlist excludes milestone snapshots, arbitrary paths and new assets.
  const hash = files.get(path);
  if (!hash || (u.searchParams.has('v') && !hash.startsWith(u.searchParams.get('v')))) return;
  event.respondWith((async () => {
    const cached = await (await caches.open(name)).match(url(path));
    if (!cached) return fetch(req);
    if (path === 'version.json' || path === 'index.html') {
      try {
        const live = await fetch(req);
        if (live.ok) return live;
      } catch { /* Reopen the complete copy when the network is unavailable. */ }
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('Range') || '');
    if (!range) return cached;
    const body = await cached.blob(), start = Number(range[1]);
    const end = Math.min(body.size - 1, range[2] ? Number(range[2]) : body.size - 1);
    if (end < start) return new Response(null,{status:416});
    return new Response(body.slice(start,end+1,body.type), {status:206,headers:{
      'Content-Range':`bytes ${start}-${end}/${body.size}`, 'Content-Length':String(end-start+1)
    }});
  })());
});
