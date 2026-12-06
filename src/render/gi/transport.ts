/** Deterministic, bounded diffuse transport; no renderer dependency (runs in a worker). */
export type Vec3 = [number, number, number];
/** Full edge vectors, outward normal u×v; power is radiant W, color is linear RGB. */
export interface GiAreaLight { center: Vec3; u: Vec3; v: Vec3; color: Vec3; power: number; interiorOnly?: boolean }
/** emissionColor is a linear RGB chromaticity with unit luminance; blending
 * preserves the geometry's calibrated power and its importance-sampling PDF. */
export interface GiLight { skyTop: Vec3; skyHorizon: Vec3; skyGround: Vec3; direction: Vec3; color: Vec3; intensity: number; areaLights?: readonly GiAreaLight[]; emissionScale?: number; emissionColor?: Vec3; emissionColorMix?: number; exteriorEmissionScale?: number }
export interface GiGeometry { triangles: Float32Array; colors: Float32Array; emission: Float32Array }
export interface GiGrid { min: Vec3; max: Vec3; size: Vec3; rays: number; bounces: number }
export const CAFE_GI_GRID: GiGrid = { min: [-4.85, .10, -4.85], max: [4.85, 3.22, 2.85], size: [15, 6, 13], rays: 96, bounces: 3 };
interface Node { min: Vec3; max: Vec3; start: number; end: number; id: number; left?: Node; right?: Node }
export interface Hit { distance: number; normal: Vec3; triangle: number }
interface RayHit { distance: number; nx: number; ny: number; nz: number; triangle: number }
interface Source { x: number; y: number; z: number; nx: number; ny: number; nz: number; r: number; g: number; b: number; weight: number; twoSided: boolean }
interface Area { light: GiAreaLight; nx: number; ny: number; nz: number; area: number; power: number }
interface Lighting { light: GiLight; sx: number; sy: number; sz: number; emission: number; geometryPower: number; power: number; areas: Area[] }
const fraction = (x: number): number => x - Math.floor(x);
const luminance = (r: number, g: number, b: number): number => .2126 * r + .7152 * g + .0722 * b;
const newHit = (): RayHit => ({ distance: 0, nx: 0, ny: 0, nz: 0, triangle: 0 });
const newSource = (): Source => ({ x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, r: 0, g: 0, b: 0, weight: 0, twoSided: true });

/** Median BVH with precomputed edges and allocation-free, near-first traversal. */
export class TriangleBvh {
  readonly geometry: GiGeometry;
  readonly indices: number[];
  readonly root: Node;
  readonly edges: Float32Array;
  readonly emitters: Float64Array;
  readonly emitterPower: number;
  readonly #bounds: Float32Array;
  readonly #nodes: Int32Array;
  readonly #stack = new Int32Array(64);
  readonly #near = new Float64Array(64);
  readonly #hit = newHit();
  constructor(geometry: GiGeometry) {
    if (geometry.triangles.length % 9 || geometry.triangles.length / 9 > 300000 || geometry.colors.length !== geometry.triangles.length / 3 || geometry.emission.length !== geometry.colors.length) throw new Error('The café GI geometry exceeds its 300,000 triangle bound or is malformed.');
    this.geometry = geometry;
    this.indices = Array.from({ length: geometry.triangles.length / 9 }, (_, i) => i);
    this.edges = new Float32Array(geometry.triangles.length);
    const emitters: number[] = [], nodes: Node[] = [];
    const triangleBounds = new Float32Array(this.indices.length * 6), centers = new Float32Array(this.indices.length * 3);
    let power = 0;
    for (let triangle = 0; triangle < this.indices.length; triangle++) {
      const p = geometry.triangles, j = triangle * 9, e = this.edges;
      const ax = p[j + 3]! - p[j]!, ay = p[j + 4]! - p[j + 1]!, az = p[j + 5]! - p[j + 2]!;
      const bx = p[j + 6]! - p[j]!, by = p[j + 7]! - p[j + 1]!, bz = p[j + 8]! - p[j + 2]!;
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, area2 = Math.hypot(nx, ny, nz);
      for (let axis = 0; axis < 3; axis++) {
        triangleBounds[triangle * 6 + axis] = Math.min(p[j + axis]!, p[j + axis + 3]!, p[j + axis + 6]!);
        triangleBounds[triangle * 6 + axis + 3] = Math.max(p[j + axis]!, p[j + axis + 3]!, p[j + axis + 6]!);
        centers[triangle * 3 + axis] = (p[j + axis]! + p[j + axis + 3]! + p[j + axis + 6]!) / 3;
      }
      e[j] = ax; e[j + 1] = ay; e[j + 2] = az; e[j + 3] = bx; e[j + 4] = by; e[j + 5] = bz;
      e[j + 6] = nx / (area2 || 1); e[j + 7] = ny / (area2 || 1); e[j + 8] = nz / (area2 || 1);
      const at = triangle * 3, emission = geometry.emission, energy = luminance(emission[at]!, emission[at + 1]!, emission[at + 2]!);
      if (energy > 0 && area2 > 1e-10) { power += .5 * area2 * energy; emitters.push(triangle, power); }
    }
    this.emitters = new Float64Array(emitters); this.emitterPower = power;
    const surfaceArea = (x: number, y: number, z: number): number => x * y + y * z + z * x;
    const build = (start: number, end: number, depth = 0): Node => {
      const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
      const cmin: Vec3 = [Infinity, Infinity, Infinity], cmax: Vec3 = [-Infinity, -Infinity, -Infinity];
      for (let i = start; i < end; i++) for (let axis = 0; axis < 3; axis++) {
        const triangle = this.indices[i]!;
        min[axis] = Math.min(min[axis]!, triangleBounds[triangle * 6 + axis]!); max[axis] = Math.max(max[axis]!, triangleBounds[triangle * 6 + axis + 3]!);
        cmin[axis] = Math.min(cmin[axis]!, centers[triangle * 3 + axis]!); cmax[axis] = Math.max(cmax[axis]!, centers[triangle * 3 + axis]!);
      }
      const node: Node = { min, max, start, end, id: nodes.length }; nodes.push(node);
      if (end - start <= 8) return node;
      let best = Infinity, splitAxis = -1, splitBin = 0;
      // Binned surface-area splitting avoids overlapping giant floor/wall nodes.
      if (depth < 32) for (let axis = 0; axis < 3; axis++) {
        const extent = cmax[axis]! - cmin[axis]!;
        if (extent < 1e-8) continue;
        const counts = new Int32Array(12), bounds = new Float64Array(72);
        for (let bin = 0; bin < 12; bin++) for (let k = 0; k < 6; k++) bounds[bin * 6 + k] = k < 3 ? Infinity : -Infinity;
        for (let i = start; i < end; i++) {
          const triangle = this.indices[i]!, bin = Math.min(11, Math.floor((centers[triangle * 3 + axis]! - cmin[axis]!) / extent * 12));
          counts[bin] = counts[bin]! + 1;
          for (let k = 0; k < 3; k++) { bounds[bin * 6 + k] = Math.min(bounds[bin * 6 + k]!, triangleBounds[triangle * 6 + k]!); bounds[bin * 6 + k + 3] = Math.max(bounds[bin * 6 + k + 3]!, triangleBounds[triangle * 6 + k + 3]!); }
        }
        for (let split = 0; split < 11; split++) {
          let left = 0, right = 0, lx = Infinity, ly = Infinity, lz = Infinity, lX = -Infinity, lY = -Infinity, lZ = -Infinity;
          let rx = Infinity, ry = Infinity, rz = Infinity, rX = -Infinity, rY = -Infinity, rZ = -Infinity;
          for (let bin = 0; bin < 12; bin++) {
            if (!counts[bin]) continue;
            const j = bin * 6;
            if (bin <= split) { left += counts[bin]!; lx = Math.min(lx, bounds[j]!); ly = Math.min(ly, bounds[j + 1]!); lz = Math.min(lz, bounds[j + 2]!); lX = Math.max(lX, bounds[j + 3]!); lY = Math.max(lY, bounds[j + 4]!); lZ = Math.max(lZ, bounds[j + 5]!); }
            else { right += counts[bin]!; rx = Math.min(rx, bounds[j]!); ry = Math.min(ry, bounds[j + 1]!); rz = Math.min(rz, bounds[j + 2]!); rX = Math.max(rX, bounds[j + 3]!); rY = Math.max(rY, bounds[j + 4]!); rZ = Math.max(rZ, bounds[j + 5]!); }
          }
          if (!left || !right) continue;
          const cost = left * surfaceArea(lX - lx, lY - ly, lZ - lz) + right * surfaceArea(rX - rx, rY - ry, rZ - rz);
          if (cost < best) { best = cost; splitAxis = axis; splitBin = split; }
        }
      }
      let middle = start;
      if (splitAxis >= 0) {
        const threshold = cmin[splitAxis]! + (cmax[splitAxis]! - cmin[splitAxis]!) * (splitBin + 1) / 12;
        for (let i = start; i < end; i++) if (centers[this.indices[i]! * 3 + splitAxis]! < threshold) {
          const swap = this.indices[middle]!; this.indices[middle++] = this.indices[i]!; this.indices[i] = swap;
        }
      }
      if (middle === start || middle === end) {
        const axis = cmax[0] - cmin[0] > cmax[1] - cmin[1] ? cmax[0] - cmin[0] > cmax[2] - cmin[2] ? 0 : 2 : cmax[1] - cmin[1] > cmax[2] - cmin[2] ? 1 : 2;
        const ordered = this.indices.slice(start, end).sort((a, b) => centers[a * 3 + axis]! - centers[b * 3 + axis]!);
        for (let i = 0; i < ordered.length; i++) this.indices[start + i] = ordered[i]!;
        middle = (start + end) >>> 1;
      }
      node.left = build(start, middle, depth + 1); node.right = build(middle, end, depth + 1); return node;
    };
    this.root = build(0, this.indices.length);
    this.#bounds = new Float32Array(nodes.length * 6); this.#nodes = new Int32Array(nodes.length * 4);
    for (const node of nodes) {
      const j = node.id * 6, k = node.id * 4;
      for (let a = 0; a < 3; a++) { this.#bounds[j + a] = node.min[a]!; this.#bounds[j + a + 3] = node.max[a]!; }
      this.#nodes[k] = node.left?.id ?? -1; this.#nodes[k + 1] = node.right?.id ?? -1;
      this.#nodes[k + 2] = node.start; this.#nodes[k + 3] = node.end;
    }
  }
  #box(id: number, ox: number, oy: number, oz: number, ix: number, iy: number, iz: number, limit: number): number {
    const j = id * 6, p = this.#bounds;
    let near = .0001, far = limit;
    if (Math.abs(ix) === Infinity) { if (ox < p[j]! || ox > p[j + 3]!) return Infinity; }
    else { const a = (p[j]! - ox) * ix, b = (p[j + 3]! - ox) * ix; near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b)); if (near > far) return Infinity; }
    if (Math.abs(iy) === Infinity) { if (oy < p[j + 1]! || oy > p[j + 4]!) return Infinity; }
    else { const a = (p[j + 1]! - oy) * iy, b = (p[j + 4]! - oy) * iy; near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b)); if (near > far) return Infinity; }
    if (Math.abs(iz) === Infinity) { if (oz < p[j + 2]! || oz > p[j + 5]!) return Infinity; }
    else { const a = (p[j + 2]! - oz) * iz, b = (p[j + 5]! - oz) * iz; near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b)); if (near > far) return Infinity; }
    return near;
  }
  /** No target means an early-out occlusion ray; target means nearest surface. */
  intersectInto(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, limit: number, target?: RayHit): boolean {
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz, stack = this.#stack, near = this.#near, nodes = this.#nodes, e = this.edges, p = this.geometry.triangles;
    let count = 1, best = limit, found = false;
    stack[0] = 0; near[0] = this.#box(0, ox, oy, oz, ix, iy, iz, best);
    while (count) {
      const slot = --count, id = stack[slot]!, j = id * 4;
      if (near[slot]! >= best) continue;
      const left = nodes[j]!;
      if (left >= 0) {
        const right = nodes[j + 1]!, a = this.#box(left, ox, oy, oz, ix, iy, iz, best), b = this.#box(right, ox, oy, oz, ix, iy, iz, best);
        if (a < b) {
          if (b < best) { stack[count] = right; near[count++] = b; }
          if (a < best) { stack[count] = left; near[count++] = a; }
        } else {
          if (a < best) { stack[count] = left; near[count++] = a; }
          if (b < best) { stack[count] = right; near[count++] = b; }
        }
        continue;
      }
      for (let i = nodes[j + 2]!; i < nodes[j + 3]!; i++) {
        const triangle = this.indices[i]!, k = triangle * 9;
        const hx = dy * e[k + 5]! - dz * e[k + 4]!, hy = dz * e[k + 3]! - dx * e[k + 5]!, hz = dx * e[k + 4]! - dy * e[k + 3]!;
        const determinant = e[k]! * hx + e[k + 1]! * hy + e[k + 2]! * hz;
        if (Math.abs(determinant) < 1e-9) continue;
        const sx = ox - p[k]!, sy = oy - p[k + 1]!, sz = oz - p[k + 2]!, inverse = 1 / determinant;
        const u = (sx * hx + sy * hy + sz * hz) * inverse;
        if (u < 0 || u > 1) continue;
        const qx = sy * e[k + 2]! - sz * e[k + 1]!, qy = sz * e[k]! - sx * e[k + 2]!, qz = sx * e[k + 1]! - sy * e[k]!;
        const v = (dx * qx + dy * qy + dz * qz) * inverse;
        if (v < 0 || u + v > 1) continue;
        const distance = (e[k + 3]! * qx + e[k + 4]! * qy + e[k + 5]! * qz) * inverse;
        if (distance <= .0001 || distance >= best) continue;
        if (!target) return true;
        const sign = e[k + 6]! * dx + e[k + 7]! * dy + e[k + 8]! * dz > 0 ? -1 : 1;
        target.distance = best = distance; target.triangle = triangle;
        target.nx = e[k + 6]! * sign; target.ny = e[k + 7]! * sign; target.nz = e[k + 8]! * sign; found = true;
      }
    }
    return found;
  }
  intersect(origin: Vec3, direction: Vec3, limit = 100): Hit | undefined {
    if (!this.intersectInto(origin[0], origin[1], origin[2], direction[0], direction[1], direction[2], limit, this.#hit)) return;
    const h = this.#hit; return { distance: h.distance, normal: [h.nx, h.ny, h.nz], triangle: h.triangle };
  }
  sampleEmitter(selection: number, sample: number, target: Source): void {
    let lo = 0, hi = this.emitters.length / 2 - 1;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (this.emitters[mid * 2 + 1]! < selection * this.emitterPower) lo = mid + 1; else hi = mid; }
    const triangle = this.emitters[lo * 2]!, k = triangle * 9, at = triangle * 3, p = this.geometry.triangles, e = this.edges, emission = this.geometry.emission;
    const u = Math.sqrt(fraction((sample + .5) * .569840296)), v = fraction((sample + .5) * .438579021), a = 1 - u, b = u * v;
    target.x = p[k]! + e[k]! * a + e[k + 3]! * b; target.y = p[k + 1]! + e[k + 1]! * a + e[k + 4]! * b; target.z = p[k + 2]! + e[k + 2]! * a + e[k + 5]! * b;
    target.nx = e[k + 6]!; target.ny = e[k + 7]!; target.nz = e[k + 8]!;
    target.r = emission[at]!; target.g = emission[at + 1]!; target.b = emission[at + 2]!;
    target.weight = this.emitterPower / luminance(target.r, target.g, target.b); target.twoSided = true;
  }
}

function lighting(bvh: TriangleBvh, light: GiLight): Lighting {
  const length = Math.hypot(...light.direction) || 1, emission = Math.max(0, light.emissionScale ?? 1), areas: Area[] = [];
  const geometryPower = bvh.emitterPower * emission;
  let power = geometryPower;
  for (const lamp of light.areaLights ?? []) {
    const nx = lamp.u[1] * lamp.v[2] - lamp.u[2] * lamp.v[1], ny = lamp.u[2] * lamp.v[0] - lamp.u[0] * lamp.v[2], nz = lamp.u[0] * lamp.v[1] - lamp.u[1] * lamp.v[0], area = Math.hypot(nx, ny, nz);
    const weight = Math.max(0, lamp.power) / Math.PI * luminance(...lamp.color);
    if (area > 1e-8 && weight > 0) { areas.push({ light: lamp, nx: nx / area, ny: ny / area, nz: nz / area, area, power: weight }); power += weight; }
  }
  return { light, sx: light.direction[0] / length, sy: light.direction[1] / length, sz: light.direction[2] / length, emission, geometryPower, power, areas };
}

function sampleSource(bvh: TriangleBvh, state: Lighting, sample: number, target: Source): boolean {
  if (state.power <= 0) return false;
  let selected = fraction((sample + .5) * .754877666) * state.power;
  if (selected < state.geometryPower) {
    bvh.sampleEmitter(selected / state.geometryPower, sample, target);
    const color = state.light.emissionColor, blend = state.light.emissionColorMix ?? 0;
    if (color && blend > 0) {
      const energy = luminance(target.r, target.g, target.b);
      target.r += (energy * color[0] - target.r) * blend;
      target.g += (energy * color[1] - target.g) * blend;
      target.b += (energy * color[2] - target.b) * blend;
    }
    target.r *= state.emission; target.g *= state.emission; target.b *= state.emission;
    target.weight *= state.power / state.geometryPower; return true;
  }
  selected -= state.geometryPower;
  for (const area of state.areas) {
    if (selected < area.power) {
      const a = fraction((sample + .5) * .569840296) - .5, b = fraction((sample + .5) * .438579021) - .5, lamp = area.light;
      target.x = lamp.center[0] + lamp.u[0] * a + lamp.v[0] * b; target.y = lamp.center[1] + lamp.u[1] * a + lamp.v[1] * b; target.z = lamp.center[2] + lamp.u[2] * a + lamp.v[2] * b;
      target.nx = area.nx; target.ny = area.ny; target.nz = area.nz;
      const radiance = lamp.power / (Math.PI * area.area);
      target.r = lamp.color[0] * radiance; target.g = lamp.color[1] * radiance; target.b = lamp.color[2] * radiance;
      target.weight = area.area * state.power / area.power; target.twoSided = false; return true;
    }
    selected -= area.power;
  }
  return false;
}

/** Area-to-solid-angle conversion with endpoint-safe, truly occluded visibility. */
function sourceWeight(bvh: TriangleBvh, ox: number, oy: number, oz: number, source: Source): number {
  const x = source.x - ox, y = source.y - oy, z = source.z - oz, d2 = x * x + y * y + z * z;
  if (d2 < 1e-8) return 0;
  const distance = Math.sqrt(d2), dx = x / distance, dy = y / distance, dz = z / distance, dot = -(source.nx * dx + source.ny * dy + source.nz * dz);
  const cosine = source.twoSided ? Math.abs(dot) : Math.max(0, dot);
  if (!cosine || bvh.intersectInto(ox, oy, oz, dx, dy, dz, distance - .003)) return 0;
  return cosine * source.weight / d2;
}

export function skyRadiance(direction: Vec3, light: GiLight): Vec3 {
  const t = Math.abs(direction[1]), end = direction[1] >= 0 ? light.skyTop : light.skyGround;
  return light.skyHorizon.map((v, i) => v + (end[i]! - v) * t) as Vec3;
}

function traceInto(bvh: TriangleBvh, origin: Vec3, direction: Vec3, state: Lighting, bounces: number, sample: number, output: Vec3, hit: RayHit, source: Source, primaryEmission: boolean): void {
  let ox = origin[0], oy = origin[1], oz = origin[2], dx = direction[0], dy = direction[1], dz = direction[2], r = 1, g = 1, b = 1;
  const { light, sx, sy, sz } = state;
  output[0] = output[1] = output[2] = 0;
  for (let bounce = 0; bounce <= bounces; bounce++) {
    if (!bvh.intersectInto(ox, oy, oz, dx, dy, dz, 100, hit)) {
      const end = dy >= 0 ? light.skyTop : light.skyGround, t = Math.abs(dy);
      output[0] += r * (light.skyHorizon[0] + (end[0] - light.skyHorizon[0]) * t);
      output[1] += g * (light.skyHorizon[1] + (end[1] - light.skyHorizon[1]) * t);
      output[2] += b * (light.skyHorizon[2] + (end[2] - light.skyHorizon[2]) * t); break;
    }
    const at = hit.triangle * 3, emission = bvh.geometry.emission;
    // Secondary emissive hits are already represented by next-event sampling.
    if (bounce === 0 && primaryEmission) {
      const color = light.emissionColor, blend = light.emissionColorMix ?? 0;
      const energy = luminance(emission[at]!, emission[at + 1]!, emission[at + 2]!);
      for (let channel = 0; channel < 3; channel++) {
        const original = emission[at + channel]!;
        const value = color ? original + (energy * color[channel]! - original) * blend : original;
        output[channel] = output[channel]! + (channel === 0 ? r : channel === 1 ? g : b) * value * state.emission;
      }
    }
    if (bounce === bounces) break;
    const nx = hit.nx, ny = hit.ny, nz = hit.nz;
    ox += dx * hit.distance + nx * .003; oy += dy * hit.distance + ny * .003; oz += dz * hit.distance + nz * .003;
    r *= bvh.geometry.colors[at]!; g *= bvh.geometry.colors[at + 1]!; b *= bvh.geometry.colors[at + 2]!;
    const cosine = Math.max(0, nx * sx + ny * sy + nz * sz);
    if (cosine > 0 && light.intensity > 0 && !bvh.intersectInto(ox, oy, oz, sx, sy, sz, 100)) {
      const weight = light.intensity * cosine / Math.PI;
      output[0] += r * light.color[0] * weight; output[1] += g * light.color[1] * weight; output[2] += b * light.color[2] * weight;
    }
    if (sampleSource(bvh, state, sample + bounce * 113, source)) {
      const lx = source.x - ox, ly = source.y - oy, lz = source.z - oz, distance = Math.hypot(lx, ly, lz);
      const cosine = Math.max(0, (nx * lx + ny * ly + nz * lz) / (distance || 1));
      const weight = cosine > 0 ? sourceWeight(bvh, ox, oy, oz, source) * cosine / Math.PI : 0;
      output[0] += r * source.r * weight; output[1] += g * source.g * weight; output[2] += b * source.b * weight;
    }
    if (Math.max(r, g, b) < .001) break;
    const phase = bounce * .271828, number = sample + bounce * 113;
    const u = fraction((number + .5) * .754877666 + phase), v = fraction((number + .5) * .569840296 + phase * .618033989);
    let tx = Math.abs(ny) < .9 ? nz : 0, ty = Math.abs(ny) < .9 ? 0 : -nz, tz = Math.abs(ny) < .9 ? -nx : ny;
    const length = Math.hypot(tx, ty, tz) || 1; tx /= length; ty /= length; tz /= length;
    const x = Math.sqrt(u) * Math.cos(v * Math.PI * 2), y = Math.sqrt(u) * Math.sin(v * Math.PI * 2), z = Math.sqrt(1 - u);
    dx = tx * x + (ny * tz - nz * ty) * y + nx * z;
    dy = ty * x + (nz * tx - nx * tz) * y + ny * z;
    dz = tz * x + (nx * ty - ny * tx) * y + nz * z;
  }
}

/** Primary paths include sky; area sources explicitly supply visible and bounced light. */
export function traceRadiance(bvh: TriangleBvh, origin: Vec3, direction: Vec3, light: GiLight, bounces: number, sample = 0): Vec3 {
  const output: Vec3 = [0, 0, 0]; traceInto(bvh, origin, direction, lighting(bvh, light), bounces, sample, output, newHit(), newSource(), true); return output;
}

/** Four RGB L1 coefficients already convolved with the Lambert cosine kernel. */
export function solveGi(bvh: TriangleBvh, grid: GiGrid, light: GiLight, boundaryOnly = false): Float32Array {
  if (!grid.size.every(n => Number.isInteger(n) && n > 0) || grid.size[0] * grid.size[1] * grid.size[2] > 4096 || !grid.min.every(Number.isFinite) || !grid.max.every(Number.isFinite) || !Number.isFinite(grid.rays) || !Number.isFinite(grid.bounces)) throw new Error('Invalid or over-budget café GI grid.');
  const count = grid.size[0] * grid.size[1] * grid.size[2], out = new Float32Array(count * 16);
  const rays = Math.max(16, Math.min(256, Math.floor(grid.rays))), bounces = Math.max(0, Math.min(4, Math.floor(grid.bounces)));
  const origin: Vec3 = [0, 0, 0], direction: Vec3 = [0, 0, 0], value: Vec3 = [0, 0, 0], hit = newHit(), source = newSource(), state = lighting(bvh, light);
  // Common directions and bounce sequences reduce spatial hue noise between probes.
  const directions = new Float64Array(rays * 3);
  for (let ray = 0; ray < rays; ray++) {
    const h = 1 - 2 * (ray + .5) / rays, radius = Math.sqrt(1 - h * h), phi = ray * 2.399963229728653;
    directions[ray * 3] = Math.cos(phi) * radius; directions[ray * 3 + 1] = h; directions[ray * 3 + 2] = Math.sin(phi) * radius;
  }
  for (let z = 0; z < grid.size[2]; z++) for (let y = 0; y < grid.size[1]; y++) for (let x = 0; x < grid.size[0]; x++) {
    if (boundaryOnly && x > 0 && x < grid.size[0] - 1 && y > 0 && y < grid.size[1] - 1 && z > 0 && z < grid.size[2] - 1) continue;
    const index = x + grid.size[0] * (y + grid.size[1] * z), at = index * 16;
    origin[0] = grid.min[0] + (grid.max[0] - grid.min[0]) * x / Math.max(1, grid.size[0] - 1);
    origin[1] = grid.min[1] + (grid.max[1] - grid.min[1]) * y / Math.max(1, grid.size[1] - 1);
    origin[2] = grid.min[2] + (grid.max[2] - grid.min[2]) * z / Math.max(1, grid.size[2] - 1);
    for (let ray = 0; ray < rays; ray++) {
      direction[0] = directions[ray * 3]!; direction[1] = directions[ray * 3 + 1]!; direction[2] = directions[ray * 3 + 2]!;
      traceInto(bvh, origin, direction, state, bounces, ray, value, hit, source, false);
      for (let c = 0; c < 3; c++) {
        const energy = value[c]! * Math.PI / rays;
        out[at + c] = out[at + c]! + energy;
        out[at + 4 + c] = out[at + 4 + c]! + energy * 2 * direction[0];
        out[at + 8 + c] = out[at + 8 + c]! + energy * 2 * direction[1];
        out[at + 12 + c] = out[at + 12 + c]! + energy * 2 * direction[2];
      }
    }
    // Direct area-source solid angle at the probe. Primary emitter-hit emission
    // is omitted above, so broad windows and practicals are not double counted.
    for (let sample = 0; sample < 16 && sampleSource(bvh, state, sample, source); sample++) {
      const weight = sourceWeight(bvh, origin[0], origin[1], origin[2], source) / 64;
      const dx = source.x - origin[0], dy = source.y - origin[1], dz = source.z - origin[2], distance = Math.hypot(dx, dy, dz) || 1;
      for (let c = 0; c < 3; c++) {
        const energy = (c === 0 ? source.r : c === 1 ? source.g : source.b) * weight;
        out[at + c] = out[at + c]! + energy;
        out[at + 4 + c] = out[at + 4 + c]! + energy * 2 * dx / distance;
        out[at + 8 + c] = out[at + 8 + c]! + energy * 2 * dy / distance;
        out[at + 12 + c] = out[at + 12 + c]! + energy * 2 * dz / distance;
      }
    }
    // Narrow windows produce negative truncated L1 lobes. Contract all RGB
    // directions together, preserving mean energy and color rather than clamping
    // individual channels into isolated red/black interpolation artifacts.
    let contraction = 1;
    for (let c = 0; c < 3; c++) {
      const lobe = Math.hypot(out[at + 4 + c]!, out[at + 8 + c]!, out[at + 12 + c]!);
      if (lobe > 0) contraction = Math.min(contraction, .95 * out[at + c]! / lobe);
    }
    for (let k = 4; k < 16; k++) out[at + k] = out[at + k]! * contraction;
  }
  return out;
}

/** The outdoor meshes lie beyond the indoor grid. Retain their original
 * practical field instead of clamping them to the brighter indoor boundary.
 * Both fields still trace real source visibility and colored surface bounces. */
export function solveGiFields(bvh: TriangleBvh, grid: GiGrid, light: GiLight) {
  const coefficients = solveGi(bvh, grid, light);
  const same = light.exteriorEmissionScale === undefined ||
    (light.exteriorEmissionScale === light.emissionScale && !light.emissionColorMix);
  // Every exterior receiver remains beyond at least one grid edge even after
  // its 8 cm normal offset. Only boundary texels can contribute to its taps.
  const exteriorCoefficients = same ? coefficients : solveGi(bvh, grid,
    { ...light, emissionScale: light.exteriorEmissionScale, emissionColorMix: 0,
      areaLights: light.areaLights?.filter(source => !source.interiorOnly) }, true);
  return { coefficients, exteriorCoefficients };
}
