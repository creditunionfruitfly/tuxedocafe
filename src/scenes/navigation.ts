import { blocked, FURNITURE, ROOM } from './collision.ts';
export interface Waypoint { x: number; z: number }
export type Passage = (a: Waypoint, b: Waypoint) => boolean;

export function walkable(x: number, z: number, radius = .25): boolean {
  if (x < ROOM.minX + radius || x > ROOM.maxX - radius || z < ROOM.minZ + radius || z > ROOM.maxZ - radius) return false;
  for (const box of FURNITURE) if (blocked(x, z, box, radius)) return false;
  return true;
}

const distance = (a: Waypoint, b: Waypoint): number => Math.hypot(a.x - b.x, a.z - b.z);
export function clear(a: Waypoint, b: Waypoint, radius = .25, fits = walkable): boolean {
  const steps = Math.max(1, Math.ceil(distance(a, b) / .04));
  for (let i = 1; i <= steps; i++) {
    if (!fits(a.x + (b.x - a.x) * i / steps, a.z + (b.z - a.z) * i / steps, radius)) return false;
  }
  return true;
}

// Bake eight-way connections once. Check every edge, including diagonals near chair legs.
const width = 41;
export function bakeNavigation(fits = walkable, minZ = ROOM.minZ) {
  const nodes: Waypoint[] = [], edges: number[][] = [];
  for (let row = 0; row <= (ROOM.maxZ - minZ) * 4; row++) for (let col = 0; col < width; col++) {
    const p = { x: ROOM.minX + col / 4, z: minZ + row / 4 };
    const i = nodes.push(p) - 1;
    edges.push([]);
    if (!fits(p.x, p.z)) continue;
    for (const j of [i - 1, i - width - 1, i - width, i - width + 1]) {
      const q = nodes[j];
      if (q && distance(p, q) < .36 && fits(q.x, q.z) && clear(p, q, .25, fits)) {
        edges[i]!.push(j); edges[j]!.push(i);
      }
    }
  }
  return {nodes, edges, fits};
}
const floor = bakeNavigation(), {nodes, edges} = floor;

// Some pockets behind the furniture are clear but disconnected from the café.
const entry = nodes.findIndex(p => p.x === 0 && p.z === 1);
const connected = new Set([entry]);
for (const i of connected) for (const j of edges[i]!) connected.add(j);
export function reachable(x: number, z: number): boolean {
  if (!walkable(x, z)) return false;
  const point = { x, z };
  const center = Math.round((z - ROOM.minZ) * 4) * width + Math.round((x - ROOM.minX) * 4);
  for (let row = -2; row <= 2; row++) for (let col = -2; col <= 2; col++) {
    const i = center + row * width + col;
    if (connected.has(i) && clear(point, nodes[i]!)) return true;
  }
  return false;
}

/** Multi-entry A*. Occupancy filters apply only to this search, never to the static mesh. */
export function route(start: Waypoint, end: Waypoint, allowed?: Passage, radius = .25, graph = floor): Waypoint[] {
  const { nodes, edges, fits } = graph;
  if (!fits(end.x, end.z)) return [];
  // Separation can leave a smaller resident just inside the navigation margin.
  const visible = (a: Waypoint, b: Waypoint) => (!allowed || allowed(a, b)) &&
    clear(a, b, a === start && !fits(a.x, a.z) ? radius : .25, fits);
  if (visible(start, end)) return [{ ...end }];
  const cost = new Float64Array(nodes.length).fill(Infinity);
  const score = new Float64Array(nodes.length);
  const parent = new Int16Array(nodes.length).fill(-1);
  const frontier: number[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const p = nodes[i]!;
    if (!edges[i]!.length || Math.abs(p.x - start.x) > .75 || Math.abs(p.z - start.z) > .75) continue;
    if (!visible(start, p)) continue;
    cost[i] = distance(start, p);
    score[i] = cost[i]! + distance(p, end);
    frontier.push(i);
  }
  while (frontier.length) {
    let best = 0;
    for (let k = 1; k < frontier.length; k++) if (score[frontier[k]!]! < score[frontier[best]!]!) best = k;
    const i = frontier[best]!, p = nodes[i]!;
    frontier[best] = frontier[frontier.length - 1]!;
    frontier.pop();
    if (distance(p, end) <= 1 && visible(p, end)) {
      const path: Waypoint[] = [{ ...end }];
      for (let j = i; j >= 0; j = parent[j]!) path.unshift(nodes[j]!);
      const result: Waypoint[] = [];
      let from = start;
      for (let j = 0; j < path.length; j++) {
        while (j + 1 < path.length && visible(from, path[j + 1]!)) j++;
        from = path[j]!;
        result.push(from);
      }
      return result;
    }
    for (const j of edges[i]!) {
      const q = nodes[j]!, next = cost[i]! + distance(p, q);
      if (next >= cost[j]! - 1e-9 || (allowed && !allowed(p, q))) continue;
      if (cost[j] === Infinity) frontier.push(j);
      parent[j] = i; cost[j] = next; score[j] = next + distance(q, end);
    }
  }
  return [];
}
