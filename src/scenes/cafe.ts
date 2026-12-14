import { BoxGeometry, Color, DirectionalLight, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, Texture, Vector3, type Object3D, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { assetUrl } from '../core/assets.ts';
import { parseTier, type Tier } from '../core/tiers.ts';
import { batchRoom } from '../render/batch-room.ts';
import { loadCafeBake, useRoomProbe } from '../render/baked-lighting.ts';
import { createCatShadows, type CatShadows } from '../render/cat-shadows.ts';
import { cafeClockSample, clockGi, watchCafeClock } from '../render/cafe-clock.ts';
import { windowRow } from '../render/window-row.ts';
import { bindCafeSky } from '../render/cafe-sky.ts';
import type { DaylightState } from '../render/daylight.ts';
import type { createCafeGi } from '../render/gi/cafe-gi.ts';
import { supportsHdrTarget } from '../render/scene-output.ts';

type Caster = { readonly root: Object3D };
export interface Cafe {
  scene: Scene;
  readonly daylight: DaylightState;
  camera: PerspectiveCamera;
  load(tier?: Tier): Promise<void>;
  object(id: string): Object3D | undefined;
  updateLighting(x: number, y: number, z: number): void;
  lightHand(root: Object3D): void;
  setResidents(residents: readonly Caster[]): void;
  updateShadows(activeTier?: Tier): void;
  indoors(active:boolean):void;
  refreshClock(): void;
  dispose(): void;
}

function disposeMeshes(root: Object3D): void {
  const textures = new Set<Texture>();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
      material.dispose();
    }
  });
  for (const texture of textures) texture.dispose();
}

export function createCafe(renderer: WebGLRenderer, options: { lifebreather?: boolean; invalidate?: () => void; timeMinutes?: () => number | null } = {}): Cafe {
  const scene = new Scene();
  scene.background = new Color('#d6e9e2');
  const camera = new PerspectiveCamera(61, 1, .04, 60);
  camera.position.set(0, 1.6, 2.2); camera.lookAt(0, 1.25, -3); scene.add(camera);
  const fallback = new Group(); scene.add(fallback);
  const floor = new Mesh(new PlaneGeometry(10, 8), new MeshStandardMaterial({ color: '#c69c74', roughness: .67 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = -1; fallback.add(floor);
  const wall = new Mesh(new BoxGeometry(10, 3.5, .12), new MeshStandardMaterial({ color: '#eceadf' }));
  wall.position.set(0, 1.75, -5); fallback.add(wall);

  const sun = new DirectionalLight(new Color(1, .91, .75), 2.2);
  sun.position.set(-1, 6, -8); sun.target.position.set(0, .7, -1); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, far: 36 });
  sun.shadow.normalBias = .016; scene.add(sun, sun.target);
  const query = () => new URLSearchParams(location.search), direction = new Vector3();
  const sampleClock = () => cafeClockSample(new Date(), query(), options.timeMinutes?.() ?? null);
  let daylight = sampleClock(), solvedBucket = daylight.bucket;
  let sky: ReturnType<typeof bindCafeSky> | undefined;
  let row: ReturnType<typeof windowRow>;
  let stopClock: (() => void) | undefined;
  let environmentMap: ReturnType<PMREMGenerator['fromScene']> | undefined;
  let bake: Awaited<ReturnType<typeof loadCafeBake>> | undefined, gi: ReturnType<typeof createCafeGi> | undefined;
  let room: Object3D | undefined, tier: Tier = 'desktop', residents: readonly Caster[] = [], shadows: CatShadows | undefined;
  const objects = new Map<string, Object3D>();
  const stats = document.body.dataset;

  function updateSky(state: DaylightState): void {
    daylight = state;
    direction.fromArray(state.direction);
    sun.position.copy(sun.target.position).addScaledVector(direction, 12);
    sun.color.fromArray(state.color); sun.intensity = state.intensity;
    sky?.update(state); row?.update(state);
    if (scene.background instanceof Color) scene.background.fromArray(state.skyHorizon);
    bake?.probe.setTint(...state.probeTint);
    if (gi && state.bucket !== solvedBucket) { solvedBucket = state.bucket; gi.setLight(clockGi(state)); }
    stats.localHour = state.localHour.toFixed(3); stats.cloudCover = state.cloudCover.toFixed(3);
    stats.celestialLight = state.sunVisibility >= state.moonVisibility ? 'sun' : 'moon';
    options.invalidate?.();
  }

  async function loadBaked(root: Object3D): Promise<void> {
    if (supportsHdrTarget(renderer)) {
      const environment = new RoomEnvironment(), pmrem = new PMREMGenerator(renderer);
      try { environmentMap = pmrem.fromScene(environment, .04); scene.environment = environmentMap.texture; scene.environmentIntensity = .7; }
      finally { environment.dispose(); pmrem.dispose(); }
    }
    bake = await loadCafeBake(root, options.lifebreather); scene.add(bake.probe.light); useRoomProbe(root);
  }
  return {
    scene, camera, get daylight() { return daylight; }, object: id => objects.get(id),
    updateLighting(x, y, z) { bake?.probe.update(x, y, z); },
    indoors(value){sky?.indoors(value);gi?.indoors(value);},
    refreshClock() { updateSky(sampleClock()); },
    lightHand(root) { if (gi) gi.attach(root); else useRoomProbe(root); sky?.attachSubject(root); },
    setResidents(cast) {
      residents = cast;
      for (const { root } of cast) {
        if (gi) gi.attach(root); else useRoomProbe(root);
        sky?.attachSubject(root);
        root.traverse(node => {
          if (node instanceof Mesh) { node.castShadow = !!gi && node.castShadow; node.receiveShadow = !!gi; }
        });
      }
      if (room && cast.length && !gi && tier !== 'low') shadows ??= createCatShadows(room, tier === 'ultra' ? 'high' : tier);
      stats.catShadows = cast.length ? gi ? 'shadow-map' : shadows ? 'posed-atlas' : 'off' : 'off';
    },
    updateShadows(activeTier = tier) {
      if (activeTier === 'low' && shadows) {
        shadows.dispose(); shadows = undefined; stats.catShadows = 'off';
      }
      shadows?.update(residents, direction, daylight.shadowStrength);
    },
    async load(selected = parseTier(stats.tier ?? null) ?? 'desktop') {
      tier = selected;
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(assetUrl(options.lifebreather ? 'art/lighting/entry.glb' : 'art/env_cafe.glb'));
      room = gltf.scene; scene.remove(fallback); disposeMeshes(fallback); scene.add(room);
      room.traverse(node => {
        objects.set(node.name, node);
        if (node.name === 'water-bowl' || node.name === 'food-bowl' || node.name === 'scoop' || node.name === 'bin-lid') node.userData.giExclude = true;
        if (node instanceof Mesh) {
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          // The 1 mm bevels are subpixel at standing height. Blend their
          // specular normals toward the boards to avoid dotted glints while
          // keeping the grain, clear coat and baked seams intact.
          if (materials.length === 1 && materials[0]?.name === 'pine') {
            const normals = node.geometry.getAttribute('normal'), normal = new Vector3();
            for (let i = 0; i < normals.count; i++) {
              if (normals.getY(i) > .99) continue;
              normal.fromBufferAttribute(normals, i);
              normal.y += 4;
              normal.normalize();
              normals.setXYZ(i, normal.x, normal.y, normal.z);
            }
          }
          node.receiveShadow = true; node.castShadow = materials.some(m => m.name !== 'sky' && !m.transparent);
        }
      });
      stats.catShadows = 'off';
      if (tier === 'ultra') {
        try {
          const { createCafeGi } = await import('../render/gi/cafe-gi.ts');
          gi = createCafeGi(room, clockGi(daylight), status => {
            stats.giTriangles = String(status.triangles); stats.giProbes = String(status.probes);
            stats.giUpdates = String(status.updates); stats.giMs = String(Math.round(status.milliseconds));
            stats.giState = status.state; options.invalidate?.();
          });
          await gi.ready; stats.lighting = 'raycast';
        } catch (error) {
          gi?.dispose(); gi = undefined;
          console.warn('Ultra lighting could not start. Loading the café lightmap.', error);
          stats.lighting = 'baked-fallback';
        }
      } else stats.lighting = 'baked';
      if (!gi) {
        if (options.lifebreather) {
          // The RGBM bake includes direct light. Keep the animated atlas for cats.
          sun.castShadow = false;
          batchRoom(room);
        }
        await loadBaked(room);
      }
      sky = bindCafeSky(room, { baked: !gi });
      if (options.lifebreather) row = windowRow(scene, options.invalidate);
      stopClock = watchCafeClock(query, updateSky, () => options.timeMinutes?.() ?? null);
    },
    dispose() { stopClock?.(); row?.dispose(); sky?.dispose(); shadows?.dispose(); gi?.dispose(); bake?.dispose(); if (room) disposeMeshes(room); sun.dispose(); environmentMap?.dispose(); },
  };
}
