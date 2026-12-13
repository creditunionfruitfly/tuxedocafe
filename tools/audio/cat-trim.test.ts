import { expect, it } from 'vitest';
import { rate, trimCat } from './cat-trim.ts';

it('keeps 10 ms before contact, a short tail and silence at the cut', () => {
  const pcm = new Float32Array(rate);
  pcm.fill(.1, 1000, 2000);
  const take = trimCat(pcm, false, 1);
  expect(take.samples.findIndex(x => x !== 0)).toBe(480);
  expect(take.samples.at(-1)).toBe(0);
  expect(take.loopEnd).toBeNull();
  expect(() => trimCat(new Float32Array(rate), false, 1)).toThrow('silent');
});

it('blends the two ends of a loop inside matching codec guards', () => {
  const pcm = new Float32Array(rate + 800);
  pcm.fill(.2, 400, 400 + rate / 2);
  pcm.fill(-.1, 400 + rate / 2, 400 + rate);
  const take = trimCat(pcm, true, 1);
  const a = Math.round(take.loopStart * rate), b = Math.round(take.loopEnd! * rate);
  expect(b - a).toBe(rate - 960);
  expect(take.samples[a]).toBe(take.samples[b - 1]);
  expect(take.samples.slice(a - 100, a + 100)).toEqual(take.samples.slice(b - 100, b + 100));
});
