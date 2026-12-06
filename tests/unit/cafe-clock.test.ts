import { describe, expect, it } from 'vitest';
import { cafeClockSample, clockGi } from '../../src/render/cafe-clock.ts';

describe('café render clock', () => {
  const now = new Date(2026, 5, 10, 13, 15);
  it('reads local civil time without mutating the date supplied by a caller', () => {
    expect(cafeClockSample(now, new URLSearchParams()).localHour).toBe(13.25);
    expect(cafeClockSample(now, new URLSearchParams('time=00:30&weather=clear')).localHour).toBe(.5);
    expect(now.getHours()).toBe(13);
  });
  it('lets a review fix weather independently of the clock and ignores invalid overrides', () => {
    const sky = cafeClockSample(now, new URLSearchParams('time=29:91&weather=overcast'));
    expect(sky.localHour).toBe(13.25); expect(sky.cloudCover).toBe(1);
    expect(cafeClockSample(now, new URLSearchParams('weather=unknown')).cloudCover)
      .toBe(cafeClockSample(now, new URLSearchParams()).cloudCover);
  });
  it('dims the GI window and raises practical emission at night', () => {
    const sample = (time: string) => clockGi(cafeClockSample(now, new URLSearchParams({ time, weather: 'clear' })));
    const day = sample('12:00'), night = sample('00:00');
    expect(day.areaLights![0]!.power).toBeGreaterThan(500);
    expect(night.areaLights![0]!.power).toBeLessThan(1);
    expect(night.emissionScale!).toBeGreaterThan(day.emissionScale!);
  });
  it('updates bounced light every minute through sunset and amortizes midday work', () => {
    const bucket = (time: string) => cafeClockSample(now, new URLSearchParams({ time, weather: 'clear' })).bucket;
    expect(bucket('17:58')).not.toBe(bucket('17:59'));
    expect(bucket('12:01')).toBe(bucket('12:04'));
    expect(bucket('12:04')).not.toBe(bucket('12:05'));
  });
});
