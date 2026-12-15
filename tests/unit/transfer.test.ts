import {expect,it} from 'vitest';
import {SaveStore,storageKey} from '../../src/core/storage.ts';
import {Economy} from '../../src/economy/cafe.ts';
import {freshVisit,visitMigrations} from '../../src/save/visit.ts';
import {exportVisit,importVisit} from '../../src/save/transfer.ts';

function named() {
  const visit = freshVisit();
  visit.profile = {name:'Mina',pronouns:'',skin:'#abcdef',sleeve:'#123456'};
  visit.settings.leftHanded = true;
  Object.assign(visit.ledger,{cash:31,credited:true,nextTrash:12345678,bonds:{juniper:.56}});
  return visit;
}

it('transfers a paid walk, deadlines and settings without internal revisions or new charges',()=>{
  const visit = named();
  visit.ledger.session = {kind:'harness',resident:'juniper',paid:true,discoveries:['Watched a leaf.']};
  visit.ledger.stations.water.age = 18;
  const text = exportVisit({...visit,__tuxStorageRevision:90});
  expect(text).not.toContain('__tuxStorageRevision');
  const copy = importVisit(text);
  expect(copy).toEqual(visit);
  const game = new Economy(copy.ledger);
  game.begin(200);
  expect(game.buy(visit.ledger.session,true)).toBe(false);
  expect(game.data.cash).toBe(31);
});

it('migrates a pre-walk export and rejects invalid incoming visit data',()=>{
  const file = JSON.parse(exportVisit(named()));
  file.visit.schemaVersion = 6;
  delete file.visit.ledger.journal;
  expect(importVisit(JSON.stringify(file))).toEqual(JSON.parse(JSON.stringify(named())));
  for(const invalid of [{cash:-2},{nextTrash:-1},{session:{kind:'harness',paid:false}},{bonds:{nope:1}}]) {
    const copy = JSON.parse(exportVisit(named()));
    Object.assign(copy.visit.ledger,invalid);
    expect(()=>importVisit(JSON.stringify(copy))).toThrow();
  }
  for(const invalid of ['{}','{',JSON.stringify({...file,version:2}),JSON.stringify(named())]) {
    expect(()=>importVisit(invalid)).toThrow();
  }
});

it('backs up before replacement and blocks a stale autosave from pagehide',async()=>{
  const values = new Map<string,string>();
  const store = new SaveStore('test',{ getItem:key=>values.get(key)??null, setItem:(key,raw)=>{values.set(key,raw);} },freshVisit,visitMigrations);
  const old = named(), next = named();
  next.ledger.cash = 9;
  await store.replace('visit',old,next);
  await store.save('visit',old);
  expect((await store.load('visit:recovery')).ledger.cash).toBe(31);
  expect((await store.load('visit')).ledger.cash).toBe(9);
  expect(values.has(storageKey('main','visit'))).toBe(false);
});

it('refuses destructive replacement if persistent storage is blocked',async()=>{
  const store = new SaveStore('test',null,freshVisit,visitMigrations);
  await store.save('visit',named());
  await expect(store.replace('visit',named(),freshVisit())).rejects.toThrow();
  expect((await store.load('visit')).ledger.cash).toBe(31);
});

it('keeps newer visits safe when a stale tab previews a backup before importing',async()=>{
  const values = new Map<string,string>();
  const storage = {getItem:(key:string)=>values.get(key)??null,setItem:(key:string,raw:string)=>{values.set(key,raw);}};
  const stale = new SaveStore('test',storage,freshVisit,visitMigrations);
  const other = new SaveStore('test',storage,freshVisit,visitMigrations);
  const next = named();
  next.ledger.cash = 23;
  await other.replace('visit',named(),next);
  await stale.load('visit:recovery',true);
  await expect(stale.replace('visit',named(),named())).rejects.toThrow();
  expect((await stale.load('visit')).ledger.cash).toBe(23);
});

it.each([true,false])('rolls back a failed fallback import with prior recovery %s',async hasBackup=>{
  const key = storageKey('test','visit');
  const backupKey = key+':recovery';
  const values = new Map([[key,JSON.stringify(named())]]);
  if (hasBackup) values.set(backupKey,JSON.stringify(freshVisit()));
  const before = new Map(values);
  let writes = 0;
  const store = new SaveStore('test',{
    getItem:key=>values.get(key)??null,
    setItem:(key,raw)=>{
      if (++writes===2) throw new DOMException('Storage full','QuotaExceededError');
      values.set(key,raw);
    },
    removeItem:key=>{values.delete(key);},
  },freshVisit,visitMigrations);
  await expect(store.replace('visit',named(),freshVisit())).rejects.toMatchObject({name:'QuotaExceededError'});
  expect(values).toEqual(before);
  const continued = named();
  continued.ledger.cash = 15;
  await store.save('visit',continued);
  expect((await store.load('visit')).ledger.cash).toBe(15);
});
