import { expect, it } from 'vitest';
import { chooseTier, parseTier, residentLod, TierBenchmark, needsTierReload, TIER_CONFIG } from '../../src/core/tiers.ts';
import { mayReload } from '../../src/core/update-check.ts';
it('chooses a tier against memory, cores and measured frame budget', () => {
 const probe = { mobile: false, memory: 8, cores: 8, samples: 4 };
 expect(chooseTier(probe,16)).toBe('high'); expect(chooseTier({...probe,mobile:true},16)).toBe('phone'); expect(chooseTier({...probe,memory:2},16)).toBe('low'); expect(chooseTier(probe,28)).toBe('low'); expect(chooseTier(probe,20)).toBe('low'); expect(parseTier('bogus')).toBeNull();
 const benchmark = new TierBenchmark(); let result = null; for(let t=1;t<2100;t+=16) result = benchmark.update(t); expect(result).toBe(16);
});
it('recreates the page when a tier needs a different device render profile',()=>{expect(needsTierReload(true,'low')).toBe(true);expect(needsTierReload(false,'phone')).toBe(false);expect(needsTierReload(false,'high')).toBe(true);});
it('offers Ultra explicitly with desktop assets and preserves the automatic benchmark ceiling', () => {
  expect(parseTier('ultra')).toBe('ultra');
  expect(residentLod('ultra')).toBe('lod0');
  expect(TIER_CONFIG.ultra.shadows).toBe(true);
  expect(chooseTier({ mobile: false, memory: 16, cores: 16, samples: 8 }, 5)).toBe('high');
});
it('offers scene optics on Mobile High within the Mobile Medium render profile', () => {
  expect(parseTier('mobile-high')).toBe('mobile-high');
  expect(parseTier('constructor')).toBeNull();
  expect(needsTierReload(false, 'mobile-high')).toBe(false);
  expect(TIER_CONFIG['mobile-high']).toEqual({ ...TIER_CONFIG.phone, optics: true });
  expect(TIER_CONFIG.phone.optics).toBe(false);
  expect(TIER_CONFIG.low.optics).toBe(false);
  expect(TIER_CONFIG.desktop.optics).toBe(true);
  expect(TIER_CONFIG.high.optics).toBe(true);
});
it('allows asset recovery once for a build', () => { expect(mayReload('a','a')).toBe(false); expect(mayReload('a','b')).toBe(true); });
