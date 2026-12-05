import type { GiLight, Vec3 } from './transport.ts';

/** Broad exterior skylight behind the real mullions. Power and dimensions match the authored window. */
export function withWindowLight(sky: GiLight, power = 550, color: Vec3 = [.70, .84, 1], emissionScale = 1): GiLight {
  return { ...sky, emissionScale, areaLights: [{ center: [2, 2.2, -5.7], u: [4, 0, 0], v: [0, 2, 0], color, power }] };
}
