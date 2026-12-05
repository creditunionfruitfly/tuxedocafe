import { expect, it } from 'vitest';
import { withWindowLight } from '../../src/render/gi/window-source.ts';
import type { GiLight } from '../../src/render/gi/transport.ts';

it('registers the diffuse skylight outside the framed opening, directed into the room', () => {
  const sky: GiLight = { skyTop: [1, 1, 1], skyHorizon: [1, 1, 1], skyGround: [0, 0, 0], direction: [0, 1, 0], color: [1, 1, 1], intensity: 2 };
  const light = withWindowLight(sky);
  expect(light.areaLights).toEqual([{ center: [2, 2.2, -5.7], u: [4, 0, 0], v: [0, 2, 0], color: [.70, .84, 1], power: 550 }]);
  expect(sky.areaLights).toBeUndefined();
});
