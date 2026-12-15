import { Data3DTexture, DataUtils, HalfFloatType, LinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, Vector3, type Object3D, type Material } from 'three';
import { addMaterialPatch, type MaterialShaderPatch } from '../shaders/material-patches.ts';
import { CAFE_GI_GRID, type GiGeometry, type GiLight } from './transport.ts';
import { giFragmentShader, giVertexShader } from './shader.ts';
export type { GiLight } from './transport.ts';
export interface GiStatus { state: 'building' | 'ready' | 'error' | 'disposed'; triangles: number; probes: number; updates: number; milliseconds: number; error?: string }

/** Actual transformed opaque triangles; sky display is radiance, never an occluder. */
export function extractGiGeometry(root: Object3D): GiGeometry {
  const triangles: number[] = [], colors: number[] = [], emission: number[] = [], vertex = new Vector3();
  const pendants: number[] = [];
  root.updateWorldMatrix(true, true);
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (let ancestor: Object3D | null = node; ancestor; ancestor = ancestor.parent) if (!ancestor.visible || ancestor.userData.giExclude === true || ancestor.userData.giSky === true) return;
    const geometry = node.geometry, position = geometry.getAttribute('position'), index = geometry.index;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: index?.count ?? position.count, materialIndex: 0 }];
    for (const group of groups) {
      const material = materials[Array.isArray(node.material) ? group.materialIndex ?? 0 : 0];
      if (!(material instanceof MeshStandardMaterial) || !material.visible || material.name === 'sky' || material.userData.giSky === true || material.opacity < .95 || material.transparent) continue;
      const albedo = material.userData.bakeAlbedo as number[] | undefined;
      const metallic = material.metalnessMap ? material.userData.materialFamily === 'brass' ? 1 : 0 : material.metalness;
      const color = albedo ?? material.color.toArray(), emissive = material.emissive.toArray();
      const last = Math.min(group.start + group.count, index?.count ?? position.count);
      for (let i = group.start; i + 2 < last; i += 3) {
        if (material.name === 'light') pendants.push(triangles.length / 9);
        for (let k = 0; k < 3; k++) { vertex.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(node.matrixWorld); triangles.push(vertex.x, vertex.y, vertex.z); }
        for (let k = 0; k < 3; k++) { colors.push(Math.min(.95, Math.max(0, color[k]!)) * (1 - metallic)); emission.push(emissive[k]! * material.emissiveIntensity); }
      }
    }
  });
  // Match the three authored 8 W areas on the actual exported diffuser area.
  // Their visible emissive color is a hue, not a calibrated radiant intensity.
  let area = 0;
  for (const triangle of pendants) {
    const j = triangle * 9, ax = triangles[j + 3]! - triangles[j]!, ay = triangles[j + 4]! - triangles[j + 1]!, az = triangles[j + 5]! - triangles[j + 2]!;
    const bx = triangles[j + 6]! - triangles[j]!, by = triangles[j + 7]! - triangles[j + 1]!, bz = triangles[j + 8]! - triangles[j + 2]!;
    area += .5 * Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
  }
  if (area > 0) for (const triangle of pendants) for (let k = 0; k < 3; k++) emission[triangle * 3 + k] = emission[triangle * 3 + k]! * 24 / (Math.PI * area);
  if (!triangles.length) throw new Error('The café GI requires opaque room geometry.');
  return { triangles: new Float32Array(triangles), colors: new Float32Array(colors), emission: new Float32Array(emission) };
}

/** Ultra only: caller creates this once, before attaching lit room/cat materials. */
export function createCafeGi(root: Object3D, initialLight: GiLight, onUpdate?: (status: GiStatus) => void) {
  const geometry = extractGiGeometry(root), grid = CAFE_GI_GRID, count = grid.size[0] * grid.size[1] * grid.size[2];
  // Rear window x 0..4, y 1.2..3.2, with one probe of interpolation support.
  // Precompute its first-slice mask once; the floor remains fully indoor-lit.
  const aperture = new Uint8Array(grid.size[0] * grid.size[1]);
  const stepX = (grid.max[0] - grid.min[0]) / (grid.size[0] - 1), stepY = (grid.max[1] - grid.min[1]) / (grid.size[1] - 1);
  for (let y = 0; y < grid.size[1]; y++) for (let x = 0; x < grid.size[0]; x++) {
    const worldX = grid.min[0] + x * stepX, worldY = grid.min[1] + y * stepY;
    aperture[x + grid.size[0] * y] = Number(worldX >= -stepX && worldX <= 4 + stepX && worldY >= 1.2 - stepY && worldY <= 3.2 + stepY);
  }
  const textures = Array.from({ length: 4 }, () => {
    // Two z slabs share the same four samplers and interpolation fetches.
    const texture = new Data3DTexture(new Uint16Array(count * 8), grid.size[0], grid.size[1], grid.size[2] * 2);
    texture.type = HalfFloatType; texture.format = RGBAFormat; texture.minFilter = LinearFilter; texture.magFilter = LinearFilter; texture.needsUpdate = true; return texture;
  });
  const status: GiStatus = { state: 'building', triangles: geometry.triangles.length / 9, probes: count, updates: 0, milliseconds: 0 };
  const bindings = new Map<Mesh, { source: Mesh['material']; lit: Mesh['material'] }>();
  const clones = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const active={value:1};
  const patch: MaterialShaderPatch = { key: 'cafe-runtime-gi-l1', apply(shader) {
    shader.uniforms.cafeGiActive=active;
    for (let i = 0; i < 4; i++) shader.uniforms[`cafeGi${i}`] = { value: textures[i] };
    shader.uniforms.cafeGiMin = { value: new Vector3(...grid.min) }; shader.uniforms.cafeGiMax = { value: new Vector3(...grid.max) }; shader.uniforms.cafeGiSize = { value: new Vector3(...grid.size) };
    shader.vertexShader = giVertexShader(shader.vertexShader); shader.fragmentShader = giFragmentShader(shader.fragmentShader);
  } };
  const attach = (object: Object3D): void => { object.traverse(node => {
    // Streaming a detailed coat replaces the material on the existing skinned
    // mesh. Three's material.clone() leaves compile hooks behind.
    if (!(node instanceof Mesh) || bindings.get(node)?.lit === node.material) return;
    const source = node.material;
    const copy = (material: Material) => {
      if (!(material instanceof MeshStandardMaterial) || material.name === 'sky' || material.userData.giSky === true) return material;
      let clone = clones.get(material);
      if (!clone) { clone = material.clone(); clone.onBeforeCompile = material.onBeforeCompile; clone.customProgramCacheKey = material.customProgramCacheKey.bind(material); clone.lightMap = null; addMaterialPatch(clone, patch); clones.set(material, clone); }
      return clone;
    };
    node.material = Array.isArray(source) ? source.map(copy) : copy(source);
    bindings.set(node, { source, lit: node.material });
  }); };
  let resolveReady: () => void, rejectReady: (error: Error) => void;
  const ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  // Consumers may use status callbacks instead of awaiting readiness.
  void ready.catch(() => undefined);
  let worker: Worker | undefined, running = false, pending: GiLight | undefined, serial = 0, timeout: ReturnType<typeof setTimeout> | undefined;
  const fail = (error: string): void => { if (status.state === 'disposed') return; status.state = 'error'; status.error = error; worker?.terminate(); worker = undefined; if (timeout) clearTimeout(timeout); rejectReady(new Error(error)); onUpdate?.(status); };
  const send = (light: GiLight, first = false): void => {
    if (!worker) return;
    running = true;
    const id = ++serial;
    worker.postMessage({ id, light, grid, ...(first ? { geometry } : {}) }, first ? [geometry.triangles.buffer, geometry.colors.buffer, geometry.emission.buffer] : []);
    timeout = setTimeout(() => fail('The café GI worker exceeded its 45 second work limit.'), 45000);
  };
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onerror = event => fail(event.message || 'The café GI worker failed.');
    worker.onmessage = (event: MessageEvent<{ id: number; error?: string; coefficients: Float32Array; exteriorCoefficients?: Float32Array; milliseconds: number }>) => {
      if (status.state === 'disposed' || event.data.id !== serial) return;
      if (timeout) clearTimeout(timeout);
      if (event.data.error) { fail(event.data.error); return; }
      const data = event.data.coefficients;
      for (let c = 0; c < 4; c++) {
        const texture = textures[c]!, target = texture.image.data as Uint16Array;
        for (let slab = 0; slab < 2; slab++) {
          const source = slab === 0 ? data : event.data.exteriorCoefficients ?? data;
          for (let i = 0; i < count; i++) {
            const row = slab === 0 && aperture[i]
              ? event.data.exteriorCoefficients ?? data : source;
            for (let k = 0; k < 4; k++) target[(slab * count + i) * 4 + k] = DataUtils.toHalfFloat(row[i * 16 + c * 4 + k]!);
          }
        }
        texture.needsUpdate = true;
      }
      status.state = 'ready'; status.updates++; status.milliseconds = event.data.milliseconds; running = false; resolveReady(); onUpdate?.(status);
      if (pending) { const next = pending; pending = undefined; send(next); }
    };
    send(initialLight, true);
  } catch (error) { fail(String(error)); }
  attach(root);
  return { status, ready, attach, indoors(value:boolean){active.value=Number(value);}, setLight(light: GiLight): void { if (status.state === 'error' || status.state === 'disposed') return; if (running) pending = light; else send(light); }, dispose(): void {
    if (status.state === 'disposed') return;
    status.state = 'disposed'; if (timeout) clearTimeout(timeout); worker?.terminate(); worker = undefined; pending = undefined; rejectReady(new Error('The café GI was disposed.'));
    for (const [mesh, { source, lit }] of bindings) if (mesh.material === lit) mesh.material = source;
    for (const material of clones.values()) material.dispose(); for (const texture of textures) texture.dispose(); bindings.clear(); clones.clear();
  } };
}
