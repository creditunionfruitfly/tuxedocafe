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
const keyFor = (path, hash) => url(path) + (path.startsWith('assets/') ? '?v=' + hash.slice(0, 12) : '');
async function stage() {
  const cache = await caches.open(name);
  const pending = [...files];
  let failed;
  async function download() {
    while (pending.length && !failed) {
      const [path, hash] = pending.pop();
      const source = keyFor(path, hash);
      if (await cache.match(source)) continue;
      try {
        // Native integrity checking avoids a second full download's worth of
        // cloned response bodies in the renderer during the first visit.
        const integrity = 'sha256-' + self.btoa(hash.match(/../g).map(pair => String.fromCharCode(parseInt(pair,16))).join(''));
        const request = new Request(source, { cache:'no-cache', integrity });
        if (request.integrity === integrity) {
          await cache.add(request);
          continue;
        }
        // Older WebViews may ignore RequestInit.integrity. Still fail closed.
        const response = await fetch(request);
        if (!response.ok) throw Error('Download interrupted');
        const bytes = await response.clone().arrayBuffer();
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        if (digest.toHex ? digest.toHex() !== hash : [...digest].map(n => n.toString(16).padStart(2,'0')).join('') !== hash) {
          throw Error('Update in progress');
        }
        await cache.put(source, response);
      } catch (error) { failed = error; }
    }
  }
  await Promise.all([download(),download(),download()]);
  if (failed) throw failed;
  await cache.put(url('.complete'),new Response(name));
  await self.skipWaiting();
}
self.addEventListener('install', event => event.waitUntil(stage().catch(async error => {
  await tell(error.name === 'QuotaExceededError' ? 'storage' : 'paused');
  throw error;
})));
self.addEventListener('activate', event => event.waitUntil((async () => {
  await self.clients.claim();
  // Keep the last complete generation for lazy imports from an open visit.
  let kept = false;
  for (const old of (await caches.keys()).reverse()) {
    if (!old.startsWith(prefix) || old === name) continue;
    if (!kept && await (await caches.open(old)).match(url('.complete'))) kept = true;
    else await caches.delete(old);
  }
  await tell('ready');
})()));
self.addEventListener('message', event => {
  if (event.data !== 'check-offline') return;
  event.waitUntil((async () => {
    const keys = await (await caches.open(name)).keys();
    if (keys.length !== files.size + 1) await stage();
    await tell('ready');
  })().catch(error => tell(error.name === 'QuotaExceededError' ? 'storage' : 'paused')));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return;
  const u = new URL(req.url);
  const path = u.href.slice(scope.length).split('?')[0] || 'index.html';
  // Exact allowlist excludes milestone snapshots, arbitrary paths and new assets.
  const hash = files.get(path);
  if (!hash || (u.searchParams.has('v') && hash.slice(0,12) !== u.searchParams.get('v'))) {
    if (!path.startsWith('bundle/') && !path.startsWith('assets/')) return;
    event.respondWith((async () => {
      for (const old of await caches.keys()) {
        if (old === name || !old.startsWith(prefix)) continue;
        const cache = await caches.open(old);
        if (!await cache.match(url('.complete'))) continue;
        const previous = await cache.match(req);
        if (previous) return previous;
      }
      return fetch(req);
    })());
    return;
  }
  event.respondWith((async () => {
    const cached = await (await caches.open(name)).match(keyFor(path, hash));
    if (!cached) return fetch(req);
    if (path === 'version.json') {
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
