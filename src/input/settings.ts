import { parseTier } from '../core/tiers.ts';
export type SoundfontId = 'aero' | 'c64';
export interface Settings { reducedMotion: boolean; catMode: boolean; leftHanded: boolean; holdToggle: boolean; holdMs: number; captions: boolean; tier: string; master: number; music: number; effects: number; soundfont: SoundfontId; timeMinutes: number | null }
export const DEFAULT_SETTINGS: Settings = { reducedMotion: false, catMode: true, leftHanded: false, holdToggle: false, holdMs: 250, captions: true, tier: 'auto', master: 1, music: 1, effects: 1, soundfont: 'aero', timeMinutes: null };
export function cleanSettings(value: Partial<Settings>): Settings {
  const result = { ...DEFAULT_SETTINGS };
  for (const key of ['reducedMotion', 'leftHanded', 'holdToggle', 'captions'] as const) {
    if (typeof value[key] === 'boolean') result[key] = value[key];
  }
  result.tier = parseTier(typeof value.tier === 'string' ? value.tier : null) ?? 'auto';
  result.soundfont = value.soundfont === 'c64' ? 'c64' : 'aero';
  result.catMode = value.catMode !== false;
  result.timeMinutes = typeof value.timeMinutes === 'number' && Number.isInteger(value.timeMinutes) && value.timeMinutes >= 0 && value.timeMinutes < 1440 ? value.timeMinutes : null;
  result.holdMs = Math.max(150, Math.min(1000, Number(value.holdMs) || 250));
  for (const key of ['master', 'music', 'effects'] as const) {
    result[key] = Math.max(0, Math.min(1, Number(value[key] ?? DEFAULT_SETTINGS[key]) || 0));
  }
  return result;
}
