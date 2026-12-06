import { DataTexture, LinearFilter, Mesh, MeshStandardMaterial, NoColorSpace, RGBAFormat, UnsignedByteType, Vector2, Vector3, type Object3D } from 'three';
import type { Tier } from '../core/tiers.ts';
import { addMaterialPatch } from './shaders/material-patches.ts';

// A ground-projected directional atlas: RG is the first receiver's height,
// B is articulated cat coverage. One lookup, no render pass or added geometry.
const SIZE = 256, MIN_X = -8, MIN_Z = -8, WIDTH = 16, DEPTH = 14;
const MIN_Y = -.25, HEIGHT = 3, EMPTY = -100;
type Caster = { readonly root: Object3D };
type Segment = { a: Object3D; b: Object3D; radius: number };
export interface CatShadows {
  readonly texture: DataTexture | null;
  update(residents: readonly Caster[], surfaceToSun: Vector3, strength?: number): void;
  dispose(): void;
}

/** Analytic capsules follow the real rig, including its gait, seat and tail pose. */
function rig(root: Object3D): Segment[] {
  const segments: Segment[] = [];
  const add = (a: string, b: string, radius: number): void => {
    const first = root.getObjectByName(a), last = root.getObjectByName(b);
    if (first && last) segments.push({ a: first, b: last, radius });
  };
  add('pelvis', 'spine_03', .12); add('spine_03', 'spine_05', .105);
  add('spine_05', 'head', .08); add('head', 'head', .115);
  for (const side of ['L', 'R']) {
    add(`ear_${side}_01`, `ear_${side}_02`, .03);
    add(`front_${side}_scapula`, `front_${side}_fore`, .045);
    add(`front_${side}_fore`, `front_${side}_paw`, .035);
    add(`front_${side}_paw`, `front_${side}_toe`, .043);
    add(`hind_${side}_thigh`, `hind_${side}_hock`, .06);
    add(`hind_${side}_hock`, `hind_${side}_paw`, .035);
    add(`hind_${side}_paw`, `hind_${side}_toe`, .044);
  }
  for (let i = 1; i < 12; i += 2) add(`tail_${String(i).padStart(2, '0')}`, `tail_${String(Math.min(i + 2, 12)).padStart(2, '0')}`, .023);
  return segments;
}

/** Capture only actual upward surfaces, excluding ceiling and outdoor scenery. */
function receivers(room: Object3D): Float32Array {
  const triangles: number[] = [], a = new Vector3(), b = new Vector3(), c = new Vector3(), normal = new Vector3(), edge = new Vector3();
  room.updateWorldMatrix(true, true);
  room.traverse(node => {
    if (!(node instanceof Mesh) || !node.visible) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    if (materials.every(m => m.transparent || !(m instanceof MeshStandardMaterial))) return;
    const p = node.geometry.getAttribute('position'), index = node.geometry.index;
    if (!p) return;
    const count = index?.count ?? p.count;
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(p, index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
      b.fromBufferAttribute(p, index ? index.getX(i + 1) : i + 1).applyMatrix4(node.matrixWorld);
      c.fromBufferAttribute(p, index ? index.getX(i + 2) : i + 2).applyMatrix4(node.matrixWorld);
      normal.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
      if (normal.y < .85 || Math.max(a.y, b.y, c.y) > 2.35 || Math.min(a.z, b.z, c.z) < -5.2
        || Math.max(a.z, b.z, c.z) > 3.2 || Math.max(Math.abs(a.x), Math.abs(b.x), Math.abs(c.x)) > 5.2) continue;
      triangles.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  });
  return new Float32Array(triangles);
}

/** Baked tiers get posed cast shadows; Ultra uses true direct-light shadow maps. */
export function createCatShadows(room: Object3D, tier: Tier): CatShadows {
  if (tier === 'low' || tier === 'ultra') return { texture: null, update() {}, dispose() {} };
  const data = new Uint8Array(SIZE * SIZE * 4), depth = new Float32Array(SIZE * SIZE);
  const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat, UnsignedByteType);
  texture.name = 'posed-cat-receiver-shadow'; texture.colorSpace = NoColorSpace;
  texture.minFilter = texture.magFilter = LinearFilter; texture.generateMipmaps = false;
  const slope = new Vector2(), strength = { value: 0 }, triangles = receivers(room);
  const rigs = new WeakMap<Object3D, Segment[]>(), a = new Vector3(), b = new Vector3(), scale = new Vector3();
  let initialized = false, disposed = false;
  room.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!(material instanceof MeshStandardMaterial)) continue;
      addMaterialPatch(material, { key: 'posed-cat-shadow-v1', apply(shader) {
        Object.assign(shader.uniforms, { catShadowMap: { value: texture }, catShadowSlope: { value: slope }, catShadowStrength: strength });
        shader.vertexShader = `varying vec3 vCatShadowWorld; varying float vCatShadowUp;\n${shader.vertexShader}`
          .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vCatShadowWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vCatShadowUp = inverseTransformDirection( transformedNormal, viewMatrix ).y;`);
        shader.fragmentShader = `uniform sampler2D catShadowMap; uniform vec2 catShadowSlope; uniform float catShadowStrength;
varying vec3 vCatShadowWorld; varying float vCatShadowUp;\n${shader.fragmentShader}`
          .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
if ( catShadowStrength > 0.0 && vCatShadowUp > 0.6 ) {
  vec2 uv = ( vCatShadowWorld.xz - catShadowSlope * vCatShadowWorld.y - vec2( ${MIN_X.toFixed(1)}, ${MIN_Z.toFixed(1)} ) ) / vec2( ${WIDTH.toFixed(1)}, ${DEPTH.toFixed(1)} );
  vec4 shadow = texture2D( catShadowMap, uv );
  float receiverY = ( shadow.r * 65280.0 + shadow.g * 255.0 ) / 65535.0 * ${HEIGHT.toFixed(1)} + ${MIN_Y.toFixed(2)};
  float valid = float( all( greaterThanEqual( uv, vec2( 0.0 ) ) ) && all( lessThanEqual( uv, vec2( 1.0 ) ) ) && abs( receiverY - vCatShadowWorld.y ) < 0.055 );
  float shade = 1.0 - 0.48 * catShadowStrength * shadow.b * valid;
  reflectedLight.indirectDiffuse *= shade;
  reflectedLight.directDiffuse *= shade;
}`);
      } });
    }
  });

  const px = (x: number): number => (x - MIN_X) / WIDTH * SIZE - .5;
  const pz = (z: number): number => (z - MIN_Z) / DEPTH * SIZE - .5;
  function rasterRoom(): void {
    depth.fill(EMPTY);
    for (let i = 0; i < triangles.length; i += 9) {
      const ay = triangles[i + 1]!, by = triangles[i + 4]!, cy = triangles[i + 7]!;
      const ax = px(triangles[i]! - slope.x * ay), az = pz(triangles[i + 2]! - slope.y * ay);
      const bx = px(triangles[i + 3]! - slope.x * by), bz = pz(triangles[i + 5]! - slope.y * by);
      const cx = px(triangles[i + 6]! - slope.x * cy), cz = pz(triangles[i + 8]! - slope.y * cy);
      const area = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(area) < 1e-6) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(SIZE - 1, Math.floor(Math.max(ax, bx, cx)));
      const z0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))), z1 = Math.min(SIZE - 1, Math.floor(Math.max(az, bz, cz)));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / area;
        const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / area;
        if (u < -1e-5 || v < -1e-5 || u + v > 1.00001) continue;
        const y = ay * u + by * v + cy * (1 - u - v), cell = z * SIZE + x;
        if (y > depth[cell]!) depth[cell] = y;
      }
    }
    for (let i = 0; i < depth.length; i++) {
      const packed = Math.round(Math.max(0, Math.min(1, (depth[i]! - MIN_Y) / HEIGHT)) * 65535);
      data[i * 4] = packed >> 8; data[i * 4 + 1] = packed & 255; data[i * 4 + 3] = 255;
    }
  }

  function capsule(radius: number): void {
    const ax = a.x - slope.x * a.y, az = a.z - slope.y * a.y;
    const bx = b.x - slope.x * b.y, bz = b.z - slope.y * b.y;
    const rx = radius * Math.sqrt(1 + slope.x ** 2), rz = radius * Math.sqrt(1 + slope.y ** 2);
    const x0 = Math.max(0, Math.ceil(px(Math.min(ax, bx) - rx))), x1 = Math.min(SIZE - 1, Math.floor(px(Math.max(ax, bx) + rx)));
    const z0 = Math.max(0, Math.ceil(pz(Math.min(az, bz) - rz))), z1 = Math.min(SIZE - 1, Math.floor(pz(Math.max(az, bz) + rz)));
    const sx = bx - ax, sz = bz - az, denom = 1 + slope.lengthSq(), ss = slope.x * sx + slope.y * sz;
    const length = sx * sx + sz * sz - ss * ss / denom;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const dx = MIN_X + (x + .5) / SIZE * WIDTH - ax, dz = MIN_Z + (z + .5) / SIZE * DEPTH - az;
      const ds = dx * slope.x + dz * slope.y;
      const t = length < 1e-8 ? 0 : Math.max(0, Math.min(1, (dx * sx + dz * sz - ds * ss / denom) / length));
      const ex = dx - sx * t, ez = dz - sz * t, es = ex * slope.x + ez * slope.y;
      const distance = ex * ex + ez * ez - es * es / denom, r2 = radius * radius;
      if (distance >= r2) continue;
      const y = a.y + (b.y - a.y) * t - es / denom + Math.sqrt((r2 - distance) / denom), cell = z * SIZE + x;
      // The nearest receiving surface occludes every lower surface. Never cast upward.
      if (depth[cell] === EMPTY || y < depth[cell]! + .018) continue;
      const coverage = Math.min(1, (1 - distance / r2) * 3.5), offset = cell * 4 + 2;
      data[offset] = Math.max(data[offset]!, Math.round(coverage * 255));
    }
  }

  return { texture, update(residents, sun, amount = 1) {
    if (disposed) return;
    strength.value = Math.max(0, Math.min(1, amount));
    if (!Number.isFinite(sun.x + sun.y + sun.z) || sun.y <= .05) { strength.value = 0; return; }
    // Rebuild static registration only when the sun moves visibly. Both layers and
    // the shader use that same cached direction, so no platform/floor drift occurs.
    const sx = Math.max(-1.6, Math.min(1.6, sun.x / sun.y)), sz = Math.max(-1.6, Math.min(1.6, sun.z / sun.y));
    if (!initialized || Math.abs(slope.x - sx) + Math.abs(slope.y - sz) > .015) {
      slope.set(sx, sz); rasterRoom(); initialized = true;
    }
    for (let i = 2; i < data.length; i += 4) data[i] = 0;
    for (const resident of residents) {
      const root = resident.root;
      if (!root.visible) continue;
      root.updateWorldMatrix(true, true); root.getWorldScale(scale);
      let segments = rigs.get(root);
      if (!segments) { segments = rig(root); rigs.set(root, segments); }
      for (const segment of segments) {
        a.setFromMatrixPosition(segment.a.matrixWorld); b.setFromMatrixPosition(segment.b.matrixWorld);
        capsule(segment.radius * Math.max(scale.x, scale.y, scale.z));
      }
    }
    texture.needsUpdate = true;
  }, dispose() { if (disposed) return; disposed = true; strength.value = 0; texture.dispose(); } };
}
