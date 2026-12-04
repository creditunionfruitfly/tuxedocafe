import { expect, it } from 'vitest';
import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import behavior from '../../data/behavior.json' with { type: 'json' };
import type { Resident } from '../../src/cats/resident.ts';
import { CatView, clampCatView } from '../../src/scenes/cat-view.ts';
import { blocked, FURNITURE } from '../../src/scenes/collision.ts';
import { route, walkable } from '../../src/scenes/navigation.ts';

function clear(p: Vector3): void {
  expect(FURNITURE.some(box => blocked(p.x, p.z, box, .06))).toBe(false);
}

it('routes around the bowls and reaches both approach points', () => {
  for (const spot of [behavior.spots.water, behavior.spots.food]) {
    expect(walkable(spot.x, -.7)).toBe(false);
    const path = route({ x: spot.x, z: -1.6 }, spot);
    expect(path.length).toBeGreaterThan(1);
    expect(path.at(-1)).toMatchObject({ x: spot.x, z: spot.z });
  }
});

it.each([[1, -.7, 1.2, -.7], [2.3, -.7, 2, -.7], [1.4, -.3, 1.4, -.5], [1.4, -1.1, 1.4, -.9]])(
  'pulls back from the bowl perimeter near %f, %f', (x, z, px, pz) => {
    const eye = new Vector3(x, .3, z), p = new Vector3(px, .3, pz);
    clampCatView(p, eye);
    clear(p);
    expect(p.distanceTo(eye)).toBeCloseTo(.09, 2);
  });

it('leaves open floor alone and caps lag in three dimensions', () => {
  const eye = new Vector3(0, .3, 1), p = new Vector3(.1, .4, 1);
  const before = p.clone();
  clampCatView(p, eye);
  expect(p).toEqual(before);
  p.set(1, 2, 1);
  clampCatView(p, eye);
  expect(p.distanceTo(eye)).toBeCloseTo(.4);
});

it.each([false, true])('protects entry, self visibility and damping (reduced %s)', reduced => {
  const view = new CatView(new PerspectiveCamera()), root = new Object3D();
  const eye = new Vector3(1.65, .3, -.7);
  const cat = { root, eyes: (p: Vector3) => p.copy(eye) } as unknown as Resident;
  view.enter(cat);
  clear(view.camera.position);
  expect(view.camera.position.distanceTo(eye)).toBeLessThanOrEqual(.4);
  view.exit();
  eye.set(0, .3, 1);
  view.enter(cat);
  root.visible = true;
  eye.x = .2;
  view.render(.016, 1, reduced);
  expect(root.visible).toBe(false);
  expect(view.camera.position.x).toBeCloseTo(.2 * (1 - Math.exp(-.016 / (reduced ? .18 : .07))), 8);
  view.exit();
  expect(root.visible).toBe(true);
});
