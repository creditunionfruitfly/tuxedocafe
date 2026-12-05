import { BufferAttribute, Vector3 } from 'three';

// Integrate a physical comb coordinate over each original indexed UV island.
// Returns two Float32 coordinates (8 bytes/vertex), retaining vertex/index order.
export function integrateFurPhase(
  positions: Float32Array, normals: Float32Array, indices: Uint32Array, flowAtVertices: Float32Array,
): Float32Array {
  const position = new BufferAttribute(positions, 3);
  const normal = new BufferAttribute(normals, 3), flow = new BufferAttribute(flowAtVertices, 3);
  const count = position.count;
  if (normals.length !== positions.length || flowAtVertices.length !== positions.length) {
    throw new Error('Fur phase requires a normal and signed rest-space flow for every vertex');
  }
  const at = (i: number): number => indices[i]!;
  const tangent = new Float64Array(count * 3), across = new Float64Array(count * 3);
  const n = new Vector3(), t = new Vector3(), q = new Vector3();
  for (let i = 0; i < count; i++) {
    n.set(normal?.getX(i) ?? 0, normal?.getY(i) ?? 0, normal?.getZ(i) ?? 1).normalize();
    t.set(flow?.getX(i) ?? 0, flow?.getY(i) ?? 1, flow?.getZ(i) ?? 0).projectOnPlane(n);
    if (t.lengthSq() < 1e-12) t.set(1, 0, 0).projectOnPlane(n);
    t.normalize(); q.crossVectors(t, n).normalize();
    t.toArray(tangent, i * 3); q.toArray(across, i * 3);
  }
  const edges: { a: number; b: number; x: number; y: number }[] = [];
  const adjacent = Array.from({ length: count }, () => [] as number[]);
  const used = new Set<string>();
  for (let i = 0; i + 2 < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      let a = at(i + j), b = at(i + (j + 1) % 3);
      if (a > b) [a, b] = [b, a];
      const key = `${a},${b}`;
      if (a === b || used.has(key)) continue;
      used.add(key);
      let x = 0, y = 0;
      for (let axis = 0; axis < 3; axis++) {
        const delta = position.getComponent(b, axis) - position.getComponent(a, axis);
        x += delta * (across[a * 3 + axis]! + across[b * 3 + axis]!) * .5;
        y += delta * (tangent[a * 3 + axis]! + tangent[b * 3 + axis]!) * .5;
      }
      const edge = edges.length;
      edges.push({ a, b, x, y }); adjacent[a]!.push(edge); adjacent[b]!.push(edge);
    }
  }
  const pinned = new Uint8Array(count), seen = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (seen[i]) continue;
    pinned[i] = 1; seen[i] = 1;
    const queue = [i];
    for (let k = 0; k < queue.length; k++) for (const edge of adjacent[queue[k]!]!) {
      const { a, b } = edges[edge]!, neighbor = a === queue[k] ? b : a;
      if (!seen[neighbor]) { seen[neighbor] = 1; queue.push(neighbor); }
    }
  }
  const phase = new Float32Array(count * 2);
  // Jacobi-preconditioned conjugate gradients solve the pinned graph Laplacian.
  // Runs only during asset baking; runtime receives the compact result texture.
  for (let axis = 0; axis < 2; axis++) {
    const value = new Float64Array(count), residual = new Float64Array(count);
    const direction = new Float64Array(count), product = new Float64Array(count);
    for (const edge of edges) {
      const delta = axis === 0 ? edge.x : edge.y;
      residual[edge.a] = residual[edge.a]! - delta; residual[edge.b] = residual[edge.b]! + delta;
    }
    let rz = 0;
    for (let i = 0; i < count; i++) {
      if (pinned[i]) residual[i] = 0;
      direction[i] = residual[i]! / Math.max(1, adjacent[i]!.length);
      rz += residual[i]! * direction[i]!;
    }
    for (let iteration = 0; iteration < 240 && rz > 1e-18; iteration++) {
      product.fill(0);
      for (const { a, b } of edges) {
        const delta = direction[a]! - direction[b]!;
        product[a] = product[a]! + delta; product[b] = product[b]! - delta;
      }
      let denom = 0;
      for (let i = 0; i < count; i++) {
        if (pinned[i]) product[i] = 0;
        denom += direction[i]! * product[i]!;
      }
      if (denom < 1e-24) break;
      const alpha = rz / denom;
      let next = 0;
      for (let i = 0; i < count; i++) {
        value[i] = value[i]! + alpha * direction[i]!;
        residual[i] = residual[i]! - alpha * product[i]!;
        next += residual[i]! ** 2 / Math.max(1, adjacent[i]!.length);
      }
      const beta = next / rz;
      for (let i = 0; i < count; i++) direction[i] = residual[i]! / Math.max(1, adjacent[i]!.length) + beta * direction[i]!;
      rz = next;
    }
    for (let i = 0; i < count; i++) phase[i * 2 + axis] = value[i]!;
  }
  return phase;
}
