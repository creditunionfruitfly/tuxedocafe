import { Group } from 'three';
import { expect, it } from 'vitest';
import { streetTraffic } from '../../src/scenes/downtown.ts';
import layout from '../../data/downtown.json' with { type: 'json' };

function vehicles() {
  const scene = new Group();
  for (const i of layout.cars.keys()) {
    const node = new Group();
    node.name = 'traffic' + i;
    node.userData = { halfLength: 2.25, headlightHeight: .54, headlightOffset: .62 };
    for (const axle of ['front', 'rear']) {
      const pivot = new Group();
      pivot.name = axle + i; pivot.userData.wheelRadius = .31;
      node.add(pivot);
    }
    scene.add(node);
  }
  return scene;
}

it('advances opposite lanes with continuous wheel travel across the bridge wrap', () => {
  const cars = streetTraffic(vehicles(), false);
  cars.forEach(({ node, speed, light, advance }, i) => {
    expect(light).toBeNull();
    expect(node.position.z).toBe(layout.cars[i]!.z);
    const wrap = layout.period / (2 * Math.abs(speed));
    advance(wrap - .01, 1);
    const before = node.children[0]!.rotation.z;
    expect(Math.sign(node.position.x)).toBe(Math.sign(speed));
    advance(wrap + .01, 1);
    expect(Math.sign(node.position.x)).toBe(-Math.sign(speed));
    for (const axle of node.children) {
      expect(Math.cos(axle.rotation.z)).toBeCloseTo(Math.cos(before - .02 * speed / .31), 6);
    }
  });
});

it('attaches desktop spill to the front bumper and fades it by time and tunnel', () => {
  for (const { speed, light, advance } of streetTraffic(vehicles(), true)) {
    expect(light!.position.x).toBeCloseTo(Math.sign(speed) * 2.43);
    advance(1, 0);
    expect(light!.intensity).toBe(0);
    advance(1, 1);
    expect(light!.intensity).toBeGreaterThan(0);
    advance(layout.period / (2 * Math.abs(speed)), 1);
    expect(light!.intensity).toBe(0);
    light!.dispose();
  }
});

it('rejects an incomplete car before handing the scene to the render loop', () => {
  const scene = vehicles();
  scene.getObjectByName('rear1')!.removeFromParent();
  expect(() => streetTraffic(scene, false)).toThrow('Incomplete traffic rig');
});
