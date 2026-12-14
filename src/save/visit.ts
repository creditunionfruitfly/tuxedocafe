import { newLedger, restoreLedger, type Ledger } from '../economy/cafe.ts';
import { DEFAULT_SETTINGS, cleanSettings, type Settings } from '../input/settings.ts';
import type { Migrations, SavedState } from '../core/storage.ts';
export interface Profile { name: string; pronouns: string; skin: string; sleeve: string }
export interface Visit extends SavedState { schemaVersion: number; profile: Profile|null; settings: Settings; waterDone: boolean; ledger:Ledger }
export function freshVisit(): Visit { return { schemaVersion:7, profile:null, settings:{...DEFAULT_SETTINGS}, waterDone:false, ledger:newLedger() }; }
export const visitMigrations: Migrations = {
  1: save => {
    const settings = save.settings as Partial<Settings> | undefined;
    const music = settings?.music;
    return { ...save, schemaVersion: 2, settings: { ...settings, music: music === undefined || music === .6 ? DEFAULT_SETTINGS.music : music } };
  },
  2: save => {
    const settings = save.settings as Partial<Settings> | undefined;
    return { ...save, schemaVersion: 3, settings: {
      ...settings,
      master: settings?.master === .85 ? DEFAULT_SETTINGS.master : settings?.master ?? DEFAULT_SETTINGS.master,
      effects: settings?.effects === .8 ? DEFAULT_SETTINGS.effects : settings?.effects ?? DEFAULT_SETTINGS.effects,
    } };
  },
  3: save => ({ ...save, schemaVersion: 4, settings: { ...cleanSettings((save.settings ?? {}) as Partial<Settings>), soundfont: 'aero' } }),
  6: save => ({ ...save, schemaVersion:7, ledger:{...save.ledger as Ledger, journal:{}} }),
  5: save => ({ ...save, schemaVersion:6, ledger:newLedger(save.waterDone===true) }),
  4: save => ({ ...save, schemaVersion: 5, settings: { ...save.settings as Partial<Settings>, timeMinutes: null } }),
};
export function cleanVisit(value: Visit): Visit {
  const fresh=freshVisit();
  const p=value.profile;
  if(p && typeof p.name==='string' && p.name.trim() && typeof p.pronouns==='string' && typeof p.skin==='string' && typeof p.sleeve==='string' && /^#[\da-f]{6}$/i.test(p.skin) && /^#[\da-f]{6}$/i.test(p.sleeve)) fresh.profile={skin:p.skin,sleeve:p.sleeve,name:p.name.trim().slice(0,24),pronouns:p.pronouns.slice(0,32)};
  fresh.settings=cleanSettings(value.settings??{});fresh.waterDone=value.waterDone===true;
  fresh.ledger=restoreLedger(value.ledger,fresh.waterDone);return fresh;
}
