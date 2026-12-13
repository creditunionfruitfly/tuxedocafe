import { expect, it } from 'vitest';
import { objectPie, pieAngle } from '../../src/ui/hover-menu.ts';

it.each([
  ['water-bowl', 'Water bowl', ['Pick up','Fill']],
  ['food-bowl', 'Food bowl', ['Pick up','Fill']],
  ['tap', 'Tap', ['Fill']],
  ['litter-1', 'Litter box', ['Clean']],
  ['scoop', 'Scoop', ['Pick up']],
  ['table-2', 'Table', ['Place']],
  ['floor', 'Floor', ['Place']],
] as const)('anchors %s actions to the hit in shortcut order', (target, title, actions) => {
  const pie = objectPie(target, actions, 8, 321);
  expect(pie.title).toBe(title);
  expect(pie.anchor).toEqual({ target, x: 8, y: 321 });
  expect(pie.items.map(item => item.label)).toEqual([...actions, 'Cancel']);
  expect(pie.items.at(-1)?.id).toBe('cancel');
});

it('fans a single action above its target and preserves the cat layout', () => {
  expect(pieAngle(0, 2, true)).toBeCloseTo(-Math.PI / 4);
  expect(pieAngle(1, 2, true)).toBeCloseTo(-3 * Math.PI / 4);
  expect(pieAngle(0, 2, false)).toBeCloseTo(-Math.PI / 2);
  expect(pieAngle(1, 2, false)).toBeCloseTo(Math.PI / 2);
});
