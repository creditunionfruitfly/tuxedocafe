import type { Tier } from '../../src/core/tiers.ts';

export const ASSET_TRIANGLE_CAPS = {
  cafe: 300_000,
  hand: 16_000,
  sidewalk: 200_000,
  placeholderCat: 24_000,
  residentCat: { lod0: 60_000, lod1: 24_000, lod2: 8_000 },
} as const;

// Near-cat mesh ceilings for browser smoke tests, independent of resident LOD selection.
export const NEAR_CAT_TRIANGLE_CAPS = {
  ultra: 60_000,
  high: 60_000,
  desktop: 60_000,
  'mobile-high': 24_000,
  phone: 24_000,
  low: 24_000,
} as const satisfies Record<Tier, number>;
