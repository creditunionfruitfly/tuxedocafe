import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { EventBus } from '../../src/core/events.ts';
import { FixedLoop } from '../../src/core/loop.ts';
import { parseFlags } from '../../src/core/flags.ts';
import { SaveStore, migrateSave, storageKey } from '../../src/core/storage.ts';
describe('engine core', () => {
  it('removes event subscriptions without stray listeners', () => {
    const bus = new EventBus<{ n: number }>(); let n = 0;
    const off = bus.on('n', value => n += value); bus.emit('n', 2); off(); bus.emit('n', 4); expect(n).toBe(2);
  });
  it('runs 30 fixed steps per second at any render rate and bounds catch-up', () => {
    for (const fps of [30, 60, 144]) { let n = 0; const loop = new FixedLoop(() => n++, () => {}); for (let i = 0; i <= fps; i++) loop.frame(i * 1000 / fps); expect(n).toBe(30); }
    let n = 0; const loop = new FixedLoop(() => n++, () => {}); loop.frame(0); loop.frame(10000); expect(n).toBe(5);
    loop.paused = true; loop.frame(20000); expect(n).toBe(5);
  });
  it('only enables known query flags', () => { const warnings: string[] = []; expect([...parseFlags(['a'], '?flags=a,b', message => warnings.push(message))]).toEqual(['a']); expect(warnings).toHaveLength(1); });
  it('migrates once per version and rejects newer saves', () => {
    expect(migrateSave({ schemaVersion: 0 }, 1, { 0: s => ({ ...s, schemaVersion: 1, ok: true }) })).toMatchObject({ schemaVersion: 1, ok: true });
    expect(() => migrateSave({ schemaVersion: 2 }, 1, {})).toThrow();
  });
  it('backs up corrupt saves in the channel and recovers when storage is blocked', async () => {
    const memory = new Map<string, string>(); const storage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); } };
    const corrupt = readFileSync(new URL('../fixtures/saves/corrupt.json', import.meta.url), 'utf8'); memory.set(storageKey('m1', 'visit'), corrupt);
    const store = new SaveStore('m1', storage, () => ({ schemaVersion: 1, ok: true })); expect(await store.load('visit')).toMatchObject({ ok: true }); expect(memory.get(storageKey('m1', 'visit:backup'))).toBe(corrupt);
    expect(storageKey('main', 'visit')).not.toBe(storageKey('m1', 'visit'));
    const blocked = new SaveStore('pr', { getItem: () => { throw 0; }, setItem: () => { throw 0; } }, () => ({ schemaVersion: 1, ok: false })); await blocked.save('visit', { schemaVersion: 1, ok: true }); expect(await blocked.load('visit')).toMatchObject({ ok: true });
  });
  it('keeps healthy IDB authoritative except for a valid newer local write', async () => {
    const key = storageKey('clock-test', 'visit');
    const local = new Map<string, string>();
    const storage = { getItem: (name: string) => local.get(name) ?? null, setItem: (name: string, raw: string) => { local.set(name, raw); } };
    const idbRaw = JSON.stringify({ schemaVersion: 1, choice: 'idb', __tuxStorageRevision: 2 });
    const db = { transaction: () => ({ objectStore: () => ({ get: () => {
      const request = { result: idbRaw, onsuccess: null as (() => void) | null };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    } }) }) };
    vi.stubGlobal('indexedDB', { open: () => {
      const request = { result: db, onsuccess: null as (() => void) | null };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    } });
    try {
      const store = new SaveStore('clock-test', storage, () => ({ schemaVersion: 1, choice: 'fresh' }));
      await store.open();
      local.set(key, JSON.stringify({ schemaVersion: 1, choice: 'stale local', __tuxStorageRevision: 1 }));
      expect((await store.load('visit')).choice).toBe('idb');
      local.set(key, JSON.stringify({ schemaVersion: 1, choice: 'legacy local' }));
      expect((await store.load('visit')).choice).toBe('idb');
      local.set(key, '{corrupt');
      expect((await store.load('visit')).choice).toBe('idb');
      local.set(key, JSON.stringify({ schemaVersion: 1, choice: 'newer local', __tuxStorageRevision: 3 }));
      expect((await store.load('visit')).choice).toBe('newer local');
      local.set(key, JSON.stringify({ schemaVersion: 2, choice: 'unsupported', __tuxStorageRevision: 4 }));
      expect((await store.load('visit')).choice).toBe('idb');
      expect(store.current('visit')).toBe(true);
      local.set(key, '{corrupt');
      expect((await store.load('visit')).choice).toBe('idb');
    } finally { vi.unstubAllGlobals(); }
  });
});

it('can save again after backing up an unreadable record with a positive revision',async()=>{
  const key=storageKey('main','visit'),corrupt=JSON.stringify({__tuxStorageRevision:42});
  const local=new Map([[key,corrupt]]);
  const store=new SaveStore('main',{getItem:k=>local.get(k)??null,setItem:(k,v)=>{local.set(k,v);}},()=>({schemaVersion:1,cash:10}));
  expect(await store.load('visit')).toEqual({schemaVersion:1,cash:10});
  expect(local.get(key+':backup')).toBe(corrupt);
  await store.save('visit',{schemaVersion:1,cash:60});
  expect((await store.load('visit')).cash).toBe(60);
});

it('keeps an older tab from overwriting paid activities and hourly claims',async()=>{
  let raw:string|null=null;
  const storage={getItem:()=>raw,setItem:(_:string,next:string)=>{raw=next;}};
  const fresh=()=>({schemaVersion:1,cash:10,ready:0});
  const a=new SaveStore('main',storage,fresh),b=new SaveStore('main',storage,fresh);
  await a.load('visit');await b.load('visit');
  await a.save('visit',{...fresh(),cash:60,ready:3600000});
  const stale=vi.fn();b.onConflict=stale;
  await b.save('visit',fresh());await b.save('visit',fresh());
  expect(stale).toHaveBeenCalledTimes(1);
  expect(await a.load('visit')).toMatchObject({cash:60,ready:3600000});
});
