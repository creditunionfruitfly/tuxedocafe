import { expect, it } from 'vitest';
import { sampleDaylight } from '../../src/render/daylight.ts';

const at = (hour: number, minute = 0, day = 5): Date => new Date(2026, 11, day, hour, minute);

it('follows local civil-clock sunrise, noon, sunset and cool moonlit night', () => {
  const dawn = sampleDaylight(at(6), 0), noon = sampleDaylight(at(12), 0), dusk = sampleDaylight(at(17, 30), 0), night = sampleDaylight(at(0), 0);
  expect(dawn.sunDirection[1]).toBeCloseTo(0, 8); expect(noon.sunDirection[1]).toBeGreaterThan(.7);
  expect(noon.daylight).toBe(1); expect(night.daylight).toBe(0);
  expect(noon.intensity).toBeGreaterThan(2); expect(night.intensity).toBeGreaterThan(0);
  expect(night.intensity).toBeLessThan(.1); expect(night.direction).toEqual(night.moonDirection);
  expect(dusk.color[0] / dusk.color[2]).toBeGreaterThan(noon.color[0] / noon.color[2]);
  expect(night.skyTop[2]).toBeLessThan(noon.skyTop[2] * .1);
  expect(night.bakeTint[0]).toBeLessThan(.1); expect(night.practicalStrength).toBeGreaterThan(.9);
  expect(noon.practicalStrength).toBeLessThan(.2);
});

it('moves the light continuously and dims/desaturates an overcast day', () => {
  const morning = sampleDaylight(at(8), 0), evening = sampleDaylight(at(16), 0);
  expect(morning.sunDirection[0]).toBeGreaterThan(evening.sunDirection[0]);
  const clear = sampleDaylight(at(12), 0), overcast = sampleDaylight(at(12), 1);
  expect(overcast.intensity).toBeLessThan(clear.intensity * .2);
  expect(overcast.skyTop[2] - overcast.skyTop[0]).toBeLessThan(clear.skyTop[2] - clear.skyTop[0]);
  expect(overcast.bakeTint[0]).toBeLessThan(clear.bakeTint[0]);
  expect(sampleDaylight(at(12), -4).cloudCover).toBe(0);
  expect(sampleDaylight(at(12), 4).cloudCover).toBe(1);
});

it('has deterministic smooth clouds through civil midnight and distinct dates', () => {
  const before = sampleDaylight(new Date(2026, 11, 5, 23, 59, 59, 999));
  const after = sampleDaylight(new Date(2026, 11, 6, 0, 0, 0));
  expect(sampleDaylight(at(10, 20))).toEqual(sampleDaylight(at(10, 20)));
  expect(Math.abs(after.cloudCover - before.cloudCover)).toBeLessThan(.00001);
  expect(Math.abs(after.cloudPhase - before.cloudPhase)).toBeLessThan(.00001);
  for (let i = 0; i < 3; i++) expect(Math.abs(after.direction[i]! - before.direction[i]!)).toBeLessThan(.00001);
  expect(after.cloudCover).not.toBe(sampleDaylight(at(0, 0, 7)).cloudCover);
});

it('uses noon wall-clock fields even on DST transition days', () => {
  for (const date of [new Date(2026, 2, 8, 12, 30), new Date(2026, 10, 1, 12, 30)]) {
    const state = sampleDaylight(date, .3);
    expect(state.localHour).toBe(12.5);
    expect(state.sunDirection).toEqual(sampleDaylight(new Date(2026, 6, 1, 12, 30), .3).sunDirection);
  }
});

it('bounds every GiLight radiance and normalizes both celestial directions', () => {
  for (let minute = 0; minute < 1440; minute += 5) {
    const state = sampleDaylight(at(0, minute));
    for (const vector of [state.skyTop, state.skyHorizon, state.skyGround, state.color, state.bakeTint, state.probeTint, state.fillColor])
      expect(vector.every(x => Number.isFinite(x) && x >= 0)).toBe(true);
    expect(Math.hypot(...state.sunDirection)).toBeCloseTo(1, 10);
    expect(Math.hypot(...state.moonDirection)).toBeCloseTo(1, 10);
    expect(state.cloudCover).toBeGreaterThanOrEqual(0); expect(state.cloudCover).toBeLessThanOrEqual(1);
    expect(state.intensity).toBeGreaterThanOrEqual(0); expect(state.intensity).toBeLessThanOrEqual(2.4);
  }
  expect(() => sampleDaylight(new Date(NaN))).toThrow('valid local date');
});
