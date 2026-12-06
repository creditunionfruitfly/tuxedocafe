import { sampleDaylight, type DaylightState } from './daylight.ts';
import { withWindowLight } from './gi/window-source.ts';
import type { GiLight, Vec3 } from './gi/transport.ts';
import { INCANDESCENT_RGB, INCANDESCENT_LUMINANCE, pendantEmissionScale } from './pendant-light.ts';

/** Scale the exterior aperture and practical emission in the same light state as the visible sky. */
export function clockGi(state: DaylightState): GiLight {
  const altitude = Math.sqrt(Math.max(0, state.sunDirection[1]) / .78);
  const natural = state.daylight * (.16 + .84 * altitude) + .03 * state.twilight + .001 * state.moonVisibility;
  const power = 550 * natural * (1 - .34 * state.cloudCover);
  const peak = Math.max(.001, ...state.skyHorizon), color = state.skyHorizon.map(v => v / peak) as Vec3;
  const night = 1 - state.daylight;
  const light = withWindowLight(state, power, color, pendantEmissionScale(state.practicalStrength, night));
  // A weak, broad pale-plaster fill supplies the indoor ambient separately
  // from the 2700 K bulbs. It is traced/occluded and never reaches garden receivers.
  if (night > 0) light.areaLights = [...light.areaLights!, { center: [0, 3.18, -1], u: [8, 0, 0], v: [0, 0, 6],
    color: [1, .84, .68], power: 12 * night, interiorOnly: true }];
  return { ...light,
    emissionColor: INCANDESCENT_RGB.map(value => value / INCANDESCENT_LUMINANCE) as Vec3, emissionColorMix: night,
    exteriorEmissionScale: .55 + 1.45 * state.practicalStrength };
}

/** A review URL takes precedence; Settings can pin a time when no diagnostic is present. */
export function queryTimeMinutes(query: URLSearchParams): number | null {
  const fixed = query.get('time');
  return fixed && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(fixed) ? Number(fixed.slice(0, 2)) * 60 + Number(fixed.slice(3)) : null;
}
export function cafeClockSample(now: Date, query: URLSearchParams, manualMinutes: number | null = null): DaylightState {
  const minutes = queryTimeMinutes(query) ?? manualMinutes;
  const weather = query.get('weather');
  return sampleDaylight(now, weather === 'clear' ? 0 : weather === 'overcast' ? 1 : undefined, minutes === null ? undefined : minutes / 60);
}

/** The render clock wakes a parked title/lookdev scene and catches up after a hidden tab resumes. */
export function watchCafeClock(query: () => URLSearchParams, update: (state: DaylightState) => void, manualTime: () => number | null = () => null): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  function refresh(): void {
    clearTimeout(timer);
    if (document.hidden) return;
    const now = new Date(); update(cafeClockSample(now, query(), manualTime()));
    const delay = 60_000 - now.getSeconds() * 1000 - now.getMilliseconds();
    timer = setTimeout(refresh, delay);
  }
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
  if (document.hidden) update(cafeClockSample(new Date(), query(), manualTime()));
  else refresh();
  return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('pageshow', refresh); };
}
