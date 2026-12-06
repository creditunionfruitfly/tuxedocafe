import type { GiLight, Vec3 } from './gi/transport.ts';

export interface DaylightState extends GiLight {
  localHour: number; cloudCover: number; cloudPhase: number; daylight: number; twilight: number;
  sunDirection: Vec3; moonDirection: Vec3; sunVisibility: number; moonVisibility: number;
  bakeTint: Vec3; probeTint: Vec3; fillColor: Vec3; fillIntensity: number;
  practicalStrength: number; shadowStrength: number; bucket: string;
}
const clamp = (x: number): number => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => a.map((v, i) => v + (b[i]! - v) * t) as Vec3;
const scale = (v: Vec3, s: number): Vec3 => v.map(x => x * s) as Vec3;
function direction(angle: number, altitude: number): Vec3 {
  // An authored southern window-facing arc, with sunrise at 06:00 and sunset
  // at 18:00. No location is known, so this is civil time, not an ephemeris.
  const x = .18 + .28 * Math.cos(angle), y = altitude * Math.sin(angle), z = -.7;
  const length = Math.hypot(x, y, z); return [x / length, y / length, z / length];
}
function hash(n: number): number {
  let x = Math.imul(n ^ 0x6d2b79f5, 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
}

/** Local wall-clock fields avoid elapsed-since-midnight errors on DST days.
 * Clouds are a continuous authored weather schedule, never a real forecast.
 * Call only when rendering needs a new clock sample; it does not drive cat AI.
 */
export function sampleDaylight(date: Date, cloudOverride?: number, civilHour?: number): DaylightState {
  if (!Number.isFinite(date.getTime())) throw new Error('The café daylight requires a valid local date.');
  const localHour = civilHour ?? date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600 + date.getMilliseconds() / 3600000;
  const civilDay = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  const weatherTime = civilDay * 8 + localHour / 3, slot = Math.floor(weatherTime), fraction = weatherTime - slot;
  const weatherBlend = fraction * fraction * (3 - 2 * fraction);
  const authoredCover = .12 + .76 * (hash(slot) + (hash(slot + 1) - hash(slot)) * weatherBlend);
  const cloudCover = cloudOverride === undefined ? authoredCover : Number.isFinite(cloudOverride) ? clamp(cloudOverride) : authoredCover;
  const sunAngle = (localHour - 6) * Math.PI / 12, moonAngle = (localHour - 18) * Math.PI / 12;
  const sunDirection = direction(sunAngle, .9), moonDirection = direction(moonAngle, .65);
  const solarHeight = Math.sin(sunAngle), lunarHeight = Math.sin(moonAngle);
  const daylight = smooth(-.12, .2, solarHeight), sunVisibility = smooth(-.025, .08, solarHeight);
  const moonVisibility = smooth(-.025, .08, lunarHeight) * (1 - daylight);
  const twilight = 1 - smooth(.04, .3, Math.abs(solarHeight));
  const sunset = (1 - smooth(.03, .5, solarHeight)) * daylight;
  const clearTransmission = 1 - .88 * cloudCover * cloudCover;
  const daySky = mix([.26, .49, .92], [.55, .62, .70], cloudCover);
  const dayHorizon = mix([.82, .99, 1.10], [.68, .72, .76], cloudCover);
  const twilightTop = mix([.003, .006, .019], [.045, .032, .075], twilight);
  const twilightHorizon = mix([.012, .019, .041], [.23, .07, .035], twilight * (1 - .6 * cloudCover));
  const skyTop = mix(twilightTop, scale(daySky, .8 + .2 * daylight), daylight);
  const skyHorizon = mix(twilightHorizon, mix(dayHorizon, [1.25, .37, .10], sunset * (1 - cloudCover) * .8), daylight);
  // Below the horizon, a modest cool ground bounce keeps the outdoor patio
  // readable without preserving the bright baked noon sky after dark.
  const skyGround = mix([.002, .004, .009], [.11, .13, .14], daylight * (1 - .35 * cloudCover));
  const sunColor = mix([1, .27, .075], [1, .94, .83], smooth(.02, .6, solarHeight));
  const moonColor: Vec3 = [.47, .63, 1];
  const sunIntensity = 2.35 * sunVisibility * (.2 + .8 * Math.sqrt(Math.max(0, solarHeight))) * clearTransmission;
  const moonIntensity = .045 * moonVisibility * (1 - .8 * cloudCover);
  const nightTint: Vec3 = [.038, .054, .095];
  const dayTint = mix([1, 1, 1], [.62, .68, .76], cloudCover);
  const bakeTint = mix(nightTint, mix(dayTint, [1.02, .65, .40], sunset * .6 * (1 - cloudCover)), daylight);
  const probeTint = [...bakeTint] as Vec3;
  const fillColor = mix([.29, .40, .67], mix([.85, .91, 1], [1, .66, .41], sunset * .5), daylight);
  const intensity = sunIntensity + moonIntensity;
  // Quantized keys bound worker GI rebuilds; displayed sky and key light stay
  // continuous. Midnight wraps without a weather or lighting discontinuity.
  const interval = Math.abs(solarHeight) < .24 ? 1 : 5;
  const bucket = `${civilDay}/${interval}/${Math.floor(localHour * 60 / interval)}:${Math.round(cloudCover * 8)}`;
  return { localHour, cloudCover, cloudPhase: (civilDay * 24 + localHour) * .025 % 1024,
    daylight, twilight, sunDirection, moonDirection, sunVisibility, moonVisibility,
    skyTop, skyHorizon, skyGround, direction: sunIntensity >= moonIntensity ? sunDirection : moonDirection,
    color: sunIntensity >= moonIntensity ? sunColor : moonColor, intensity,
    bakeTint, probeTint, fillColor, fillIntensity: .06 + .5 * daylight * (1 - .45 * cloudCover),
    practicalStrength: 1 - .88 * daylight, shadowStrength: clamp(sunIntensity / 2 + moonIntensity * 2), bucket };
}
