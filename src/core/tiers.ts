export interface Probe { mobile: boolean; memory: number; cores: number; samples: number }
const phone = { min: .7, max: .9, target: 60, shadows: false, aa: 2, desktop: false, optics: false } as const;
export const TIER_CONFIG = {
  ultra: { min: .85, max: 1, target: 60, shadows: true, aa: 8, desktop: true, optics: true },
  high: { min: 1, max: 1, target: 60, shadows: true, aa: 8, desktop: true, optics: true },
  desktop: { min: .85, max: 1, target: 60, shadows: true, aa: 8, desktop: true, optics: true },
  'mobile-high': { ...phone, optics: true },
  phone,
  low: { min: .65, max: .85, target: 30, shadows: false, aa: 1, desktop: false, optics: false },
} as const;
export type Tier = keyof typeof TIER_CONFIG;
export type ResidentLod = 'lod0' | 'lod1' | 'lod2';
export const residentLod = (tier: Tier): ResidentLod => tier === 'low' ? 'lod2' : TIER_CONFIG[tier].desktop ? 'lod0' : 'lod1';
export function needsTierReload(desktopProfile: boolean, tier: Tier): boolean { return desktopProfile !== TIER_CONFIG[tier].desktop; }
export function parseTier(value: string | null): Tier | null { return value && Object.hasOwn(TIER_CONFIG, value) ? value as Tier : null; }
export function chooseTier(probe: Probe, milliseconds: number): Tier {
  if (milliseconds > 25 || probe.memory < 3 || probe.cores < 4) return 'low';
  if (milliseconds > 19) return 'low';
  if (probe.mobile) return 'phone';
  return probe.memory >= 8 && probe.cores >= 8 && probe.samples >= 4 && milliseconds <= 17 ? 'high' : 'desktop';
}
export function probeDevice(context: WebGL2RenderingContext): Probe {
  const device = navigator as Navigator & { deviceMemory?: number };
  return { mobile: matchMedia('(pointer: coarse)').matches, memory: device.deviceMemory ?? 4, cores: device.hardwareConcurrency || 4, samples: Number(context.getParameter(context.MAX_SAMPLES)) };
}
/** Two seconds of actual scene frames, dropping compilation/warmup samples. */
export class TierBenchmark {
  #start = 0; #last = 0; #samples: number[] = [];
  update(time: number): number | null {
    if (!this.#start) { this.#start = this.#last = time; return null; }
    const delta = time - this.#last; this.#last = time;
    if (time - this.#start > 250 && delta > 0) this.#samples.push(delta);
    if (time - this.#start < 2000) return null;
    this.#samples.sort((a, b) => a - b);
    return this.#samples[Math.floor(this.#samples.length * .75)] ?? 33;
  }
}
