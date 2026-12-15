import { expect, it } from 'vitest';
import product from '../../package.json' with { type: 'json' };
import { pagesGame } from '../../tools/engine/vite-distribution.ts';
import { readBuildInfo } from '../../tools/engine/vite-build-info.ts';
import { formatStamp, parseBuildInfo } from '../../src/core/build-info.ts';
import { makeAssetUrl } from '../../src/core/asset-url.ts';

it('keeps snapshots, embeds, and native games outside the live offline cache', () => {
  expect(pagesGame('main','/tuxedocafe/')).toBe(true);
  for (const channel of ['m0','m7','itch','native']) expect(pagesGame(channel,'./')).toBe(false);
  expect(pagesGame('main','/tuxedocafe/m8/')).toBe(false);
  expect(makeAssetUrl('./', { x:'123' },'x')).toBe('./assets/x?v=123');
});
it('separates product, release candidate, channel and revision', () => {
  const info = readBuildInfo('pr');
  expect(parseBuildInfo(info)).toEqual(info);
  expect(formatStamp(info)).toBe(`${product.version} · pr`);
  expect(formatStamp({ ...info, candidate: 'RC1' })).toBe(`${product.version} RC1 · pr`);
  expect(info.commit).toBeTruthy();
});
