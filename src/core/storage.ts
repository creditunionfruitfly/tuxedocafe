export interface SavedState { schemaVersion: number; [key: string]: unknown }
export interface KeyStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem?(key: string): void }
export type Migrations = Readonly<Record<number, (save: SavedState) => SavedState>>;
export function storageKey(channel: string, name: string): string { return `tuxedocafe:${channel}:${name}`; }
export function migrateSave(value: unknown, version: number, migrations: Migrations): SavedState {
  if (!value || typeof value !== 'object' || !('schemaVersion' in value)) throw new Error('Unreadable save');
  let save = value as SavedState;
  if (!Number.isInteger(save.schemaVersion) || save.schemaVersion > version) throw new Error('Unsupported save version');
  while (save.schemaVersion < version) {
    const migration = migrations[save.schemaVersion];
    if (!migration) throw new Error('Missing migration');
    const next = migration(save);
    if (next.schemaVersion !== save.schemaVersion + 1) throw new Error('Invalid migration');
    save = next;
  }
  return save;
}
/** localStorage fallback stays usable when IndexedDB is blocked or unavailable. */
export class SaveStore<T extends SavedState> {
  #db: IDBDatabase | null = null;
  #memory = new Map<string, string>();
  #revision = 0;
  #conflicted=false;
  #replacing=false;
  onConflict?:()=>void;
  #newer(raw:string|null,revision:number):boolean{
    if(!raw)return false;
    try{
      const record=JSON.parse(raw) as SavedState;
      if (!Number.isSafeInteger(record.__tuxStorageRevision) || Number(record.__tuxStorageRevision) <= revision) return false;
      // An unreadable record is handled by load's backup path, not a live tab.
      migrateSave(record, this.fresh().schemaVersion, this.migrations);
      return true;
    }catch{return false;}
  }
  #conflict():void{
    if(!this.#conflicted){this.#conflicted=true;this.onConflict?.();}
  }
  current(name:string):boolean{
    if(this.#conflicted)return false;
    try{
      if(this.#newer(this.fallback?.getItem(storageKey(this.channel,name))??null,this.#revision))this.#conflict();
    }catch{ /* IDB can still serialize writes when local storage is blocked. */ }
    return !this.#conflicted;
  }
  readonly channel: string; readonly fallback: KeyStorage | null; readonly fresh: () => T; readonly migrations: Migrations; readonly notice: (text: string) => void;
  constructor(channel: string, fallback: KeyStorage | null, fresh: () => T, migrations: Migrations = {}, notice: (text: string) => void = () => {}) { this.channel = channel; this.fallback = fallback; this.fresh = fresh; this.migrations = migrations; this.notice = notice; }
  async open(): Promise<void> {
    try {
      this.#db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(`tuxedocafe-${this.channel}`, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('saves');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('Storage busy'));
      });
    } catch { this.#db = null; }
  }
  async load(name: string, preview = false): Promise<T> {
    const key = storageKey(this.channel, name);
    let idbRaw: string | null = null;
    try {
      if (this.#db) idbRaw = await new Promise<string | null>((resolve, reject) => {
        const request = this.#db!.transaction('saves').objectStore('saves').get(name);
        request.onsuccess = () => resolve(typeof request.result === 'string' ? request.result : null);
        request.onerror = () => reject(request.error);
      });
    } catch { /* A local copy is kept below. */ }
    let localRaw: string | null;
    try { localRaw = this.fallback?.getItem(key) ?? this.#memory.get(key) ?? null; }
    catch { localRaw = this.#memory.get(key) ?? null; }
    const parse = (raw: string | null): { value: T; revision: number } | null => {
      if (raw === null) return null;
      try {
        const parsed = JSON.parse(raw) as SavedState;
        const value = migrateSave(parsed, this.fresh().schemaVersion, this.migrations) as T;
        const revision = Number.isSafeInteger(parsed.__tuxStorageRevision) && Number(parsed.__tuxStorageRevision) >= 0
          ? Number(parsed.__tuxStorageRevision) : 0;
        return { value, revision };
      } catch { return null; }
    };
    const idb = parse(idbRaw), local = parse(localRaw);
    // Older saves have revision zero. IDB wins a tie, while a newer synchronous
    // local write survives an interrupted IDB transaction on immediate reload.
    const selected = local && (!idb || local.revision > idb.revision) ? local : idb;
    if (selected) {
      if (!preview) this.#revision = Math.max(this.#revision, selected.revision);
      return selected.value;
    }
    const raw = idbRaw ?? localRaw;
    if (preview || raw === null) return this.fresh();
    this.#memory.set(`${key}:backup`, raw);
    try { this.fallback?.setItem(`${key}:backup`, raw); } catch { /* The memory backup is retained. */ }
    try { if (this.#db) this.#db.transaction('saves', 'readwrite').objectStore('saves').put(raw, `${name}:backup`); } catch { /* Backups also remain in memory. */ }
    this.notice('Your previous save was kept as a backup. A fresh visit is ready.');
    const fresh = this.fresh(); await this.save(name, fresh); return fresh;
  }
  /** Persist both records before reloading. Block the old session's pagehide autosave. */
  async replace(name:string, previous:T, incoming:T):Promise<void> {
    if (this.#replacing || !this.current(name)) throw new Error('Visit changed');
    const revision = this.#revision + 1;
    const backupName = name + ':recovery';
    const backup = JSON.stringify({...previous, __tuxStorageRevision:revision});
    const replacement = JSON.stringify({...incoming, __tuxStorageRevision:revision});
    this.#replacing = true;
    try {
      if (this.#db) {
        await new Promise<void>((resolve,reject) => {
          const tx = this.#db!.transaction('saves','readwrite');
          const table = tx.objectStore('saves');
          const read = table.get(name);
          read.onsuccess = () => {
            if (!this.current(name) || this.#newer(read.result,this.#revision)) {
              this.#conflict();
              tx.abort();
              return;
            }
            table.put(backup,backupName);
            table.put(replacement,name);
          };
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error ?? new Error('Replacement cancelled'));
        });
      }
      try {
        if (!this.fallback) throw new Error('No persistent storage');
        const backupKey = storageKey(this.channel,backupName);
        const previousBackup = this.fallback.getItem(backupKey);
        this.fallback.setItem(backupKey, backup);
        try {
          this.fallback.setItem(storageKey(this.channel,name), replacement);
        } catch (error) {
          // Web Storage has no transaction. Roll back the first write on quota failure.
          if (previousBackup === null) this.fallback.removeItem?.(backupKey);
          else this.fallback.setItem(backupKey,previousBackup);
          throw error;
        }
      } catch (error) {
        // A committed IDB transaction alone is sufficient. Memory alone is not.
        if (!this.#db) throw error;
      }
      this.#revision = revision;
    } catch (error) {
      this.#replacing = false;
      throw error;
    }
  }
  async save(name: string, value: T): Promise<void> {
    if(this.#replacing || !this.current(name))return;
    const previous=this.#revision;
    const raw = JSON.stringify({ ...value, __tuxStorageRevision: ++this.#revision }); const key = storageKey(this.channel, name);
    this.#memory.set(key, raw);
    try { this.fallback?.setItem(key, raw); } catch { /* Memory works for this visit. */ }
    try {
      if (this.#db) await new Promise<void>((resolve, reject) => {
        const tx=this.#db!.transaction('saves','readwrite'),table=tx.objectStore('saves');
        const request=table.get(name);
        request.onsuccess=()=>{
          if(this.#newer(request.result,previous))this.#conflict();
          if(!this.#conflicted)table.put(raw,name);
        };
        tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
      });
    } catch { /* Local fallback already saved. */ }
  }
}
export function browserStorage(): KeyStorage | null { try { return localStorage; } catch { return null; } }
