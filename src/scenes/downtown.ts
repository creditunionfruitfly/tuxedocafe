import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Float32BufferAttribute, Points, PointsMaterial, DirectionalLight, FogExp2, HemisphereLight, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, Scene, Texture, Vector3,
  type Object3D, type PerspectiveCamera, type WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assetUrl } from '../core/assets.ts';
import { TIER_CONFIG, type Tier } from '../core/tiers.ts';
import { bindCafeSky } from '../render/cafe-sky.ts';
import type { DaylightState } from '../render/daylight.ts';
import { supportsHdrTarget } from '../render/scene-output.ts';
import { streetLighting, streetProbe } from '../render/street-lighting.ts';
import { streetMap } from './street-map.ts';
import layout from '../../data/downtown.json' with { type: 'json' };

export function streetTraffic(scene: Object3D, desktop: boolean) {
  return layout.cars.map(({ speed, z }, i) => {
    const node = scene.getObjectByName('traffic' + i)!;
    const axles = ['front', 'rear'].map(name => node.getObjectByName(name + i)!);
    if (axles.some(axle => !(axle?.userData.wheelRadius > 0)) ||
        !['halfLength', 'headlightHeight', 'headlightOffset'].every(k => node.userData[k] > 0)) {
      // Fail before leaving the café so an interrupted or stale load can retry.
      throw new Error('Incomplete traffic rig: ' + node.name);
    }
    const light = desktop ? new PointLight(0xffe7cf, 0, 4.5, 2) : null;
    node.position.z += z;
    const origin = node.position.x;
    if (light) {
      light.position.set(Math.sign(speed) * (node.userData.halfLength + .18), node.userData.headlightHeight, 0);
      node.add(light);
    }
    return {
      node, speed, light,
      advance(elapsed: number, night: number) {
        const travel = elapsed * speed, span = layout.period;
        node.position.x = origin + ((travel + span * .5) % span + span) % span - span * .5;
        // Keep the phase continuous when the car wraps in either direction.
        for (const axle of axles) axle.rotation.z = -travel / axle.userData.wheelRadius % (Math.PI * 2);
        if (light) light.intensity = night * 4.5 * Math.max(0, Math.min(1, (28 - Math.abs(node.position.x)) / 3));
      },
    };
  });
}

const emission: Record<string, number> = {
  light: 4.8, headlight: 4, taillight: 2.4, display: 1.1, windows: .85, signs: 1,
};

export async function downtown(tier: Tier = 'desktop', renderer?: WebGLRenderer) {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(assetUrl('art/env_sidewalk.glb'));
  const desktop = TIER_CONFIG[tier].desktop;
  const world = new Scene(), fill = new HemisphereLight(), sun = new DirectionalLight(), direction = new Vector3();
  world.add(scene, fill, sun, sun.target);
  sun.target.position.set(0, 0, -10);
  sun.castShadow = desktop;
  const resolution = tier === 'desktop' ? 1024 : 2048;
  sun.shadow.mapSize.set(resolution, resolution);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 19, bottom: -19, far: 74 });
  sun.shadow.normalBias = .028;
  const fog = world.fog = new FogExp2(0xffffff, .016);
  world.background = fog.color;
  const lamps = new Set<MeshStandardMaterial>(), owned = new Set<{ dispose(): void }>();
  if (desktop && renderer && supportsHdrTarget(renderer)) {
    world.environment = streetProbe();
    owned.add(world.environment);
  }
  const cars = streetTraffic(scene, desktop);
  for (const { light } of cars) if (light) owned.add(light);
  const lighting = streetLighting(cars);
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    owned.add(node.geometry);
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    node.receiveShadow = desktop;
    node.castShadow = desktop && materials.every(m => !m.transparent && m.name !== 'sky');
    for (const material of materials) {
      if (owned.has(material)) continue;
      owned.add(material);
      if (material.name === 'enamel') material.metalness = desktop ? .56 : .28;
      if (material.name.startsWith('display') || Object.hasOwn(emission, material.name)) lamps.add(material);
      if (material instanceof MeshStandardMaterial && material.name !== 'sky') lighting.bind(material);
      for (const item of Object.values(material)) if (item instanceof Texture) owned.add(item);
    }
  });
  const sky = bindCafeSky(scene, { baked: false });
  // A single draw grounds parked and moving vehicles, furniture and foliage.
  const tile = document.createElement('canvas'); tile.width = tile.height = 64;
  const ctx = tile.getContext('2d')!, fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, '#fff'); fade.addColorStop(.5, '#fffb'); fade.addColorStop(.8, '#fff2'); fade.addColorStop(1, '#fff0');
  ctx.fillStyle = fade; ctx.fillRect(0, 0, 64, 64);
  const texture = new CanvasTexture(tile);
  const bulbs = new BufferGeometry().setAttribute('position',
    new Float32BufferAttribute(layout.lamps.flatMap(x => [x, 3.58, -7.16]), 3));
  const glow = new Points(bulbs, new PointsMaterial({ map: texture, size: 2.65, color: 0xffb567,
    transparent: true, depthWrite: false, blending: AdditiveBlending }));
  world.add(glow); owned.add(bulbs); owned.add(glow.material);
  const shade = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: texture, color: 0x22121a, opacity: .6, transparent: true, depthWrite: false }), 64);
  shade.frustumCulled = false;
  world.add(shade); owned.add(texture); owned.add(shade.geometry); owned.add(shade.material); owned.add(shade);
  const matrix = new Matrix4();
  let count = 0;
  function patch(x: number, y: number, z: number, w: number, d: number) {
    shade.setMatrixAt(count++, matrix.makeScale(w, 1, d).setPosition(x, y, z));
  }
  function undercarriage(x: number, z: number, halfLength: number) {
    patch(x, -.133, z, 2.65 * halfLength, 2.45);
    for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) {
      patch(x + i * halfLength * .63, -.132, z + j * .76, .72, .4);
    }
  }
  for (const [x, z] of layout.planters) patch(x!, -.002, z!, 3.9, 3);
  for (const [x, z] of layout.benches) patch(x!, -.002, z!, 1.6, 2.4);
  for (const x of layout.lamps) patch(x, -.002, -7.16, .85, .85);
  for (const x of [-17, -9, 6, 15]) undercarriage(x, -8.86, 2.1);
  const fixed = count;
  const leaves = scene.getObjectByName('foliage')!, base = leaves.position.x;
  let elapsed = 0, last: DaylightState | undefined;
  return {
    world, map: streetMap, cars,
    frame(dt: number, state: DaylightState, reduced: boolean) {
      const night = 1 - state.daylight;
      if (last !== state) {
        sky.update(state); last = state;
        sun.position.copy(sun.target.position).addScaledVector(direction.fromArray(state.direction), 36);
        sun.color.fromArray(state.color); sun.intensity = state.intensity;
        sun.shadow.intensity = state.shadowStrength * .8;
        fill.color.fromArray(state.fillColor);
        fill.groundColor.setRGB(.28 + .47 * state.daylight, .28 + .23 * state.daylight, .35);
        fill.intensity = .59 + (desktop ? 1.26 : 1.68) * state.daylight;
        glow.material.opacity = .095 * night;
        glow.visible = night > .01;
        world.environmentIntensity = .16 + .36 * state.daylight;
        fog.color.fromArray(state.skyHorizon);
        for (const lamp of lamps) {
          lamp.emissiveIntensity = .12 + (emission[lamp.name] ?? emission.display!) * night;
          if (lamp.name === 'light') lamp.emissive.setRGB(1, .45, .125);
          if (lamp.name === 'headlight') lamp.emissive.setRGB(1, .81, .63);
        }
      }
      elapsed += dt;
      count = fixed;
      for (const car of cars) {
        car.advance(elapsed, night);
        undercarriage(car.node.position.x, car.node.position.z, car.node.userData.halfLength);
      }
      lighting.update(night);
      shade.count = count; shade.instanceMatrix.needsUpdate = true;
      leaves.position.x = base + (reduced ? 0 : .043 * Math.sin(elapsed * layout.swayHz * Math.PI * 2));
    },
    clamp(camera: PerspectiveCamera, x: number, z: number) {
      const p = camera.position, dx = p.x - x, dz = p.z - z;
      p.x = x; p.z = z; streetMap.slide(p, dx, dz, .12);
    },
    dispose() {
      sky.dispose(); for (const resource of owned) resource.dispose();
      sun.dispose(); fill.dispose(); world.clear();
    },
  };
}
