import layout from '../../data/downtown.json' with { type: 'json' };
import { blocked, slide, type Box2 } from './collision.ts';
import type { Waypoint } from './navigation.ts';

const { bounds, courtWidth, setback } = layout;
const box = (x:number, z:number, w:number, d:number):Box2 =>
  ({ minX:x-w/2, maxX:x+w/2, minZ:z-d/2, maxZ:z+d/2 });
const obstacles = [
  { ...bounds, maxX:-courtWidth/2, minZ:-setback-1 },
  { ...bounds, minX:courtWidth/2, minZ:-setback-1 },
  ...layout.planters.map(([x,z]) => box(x!,z!,1.17,.91)),
  ...layout.benches.map(([x,z]) => box(x!,z!,.59,1.76)),
  ...layout.lamps.map(x => box(x,-7.16,.24,.24)),
];
export function streetWalkable(x:number,z:number,r=.23) {
  return x >= bounds.minX+r && x <= bounds.maxX-r && z >= bounds.minZ+r && z <= bounds.maxZ-r &&
    !obstacles.some(b => blocked(x,z,b,r));
}
const distance = (a:Waypoint,b:Waypoint) => Math.hypot(b.x-a.x,b.z-a.z);
function visible(a:Waypoint,b:Waypoint) {
  const count = Math.ceil(distance(a,b)/.06);
  for (let i=1;i<=count;i++) if (!streetWalkable(a.x+(b.x-a.x)*i/count,a.z+(b.z-a.z)*i/count,.24)) return false;
  return true;
}
// Use the convex corners of the expanded obstacles. Cache all fixed edges
// once per visit. The central promenade remains clear for both directions.
const corners = obstacles.flatMap(b => [b.minX-.36,b.maxX+.36].flatMap(x =>
  [b.minZ-.36,b.maxZ+.36].map(z => ({x,z})))).filter(p => streetWalkable(p.x,p.z,.26));
const edges = corners.map(a => corners.map(b => visible(a,b) ? distance(a,b) : Infinity));
export function streetRoute(start:Waypoint,goal:Waypoint) {
  if (!streetWalkable(goal.x,goal.z,.25)) return [];
  if (visible(start,goal)) return [goal];
  const d = corners.map(p=>visible(start,p)?distance(start,p):Infinity);
  const visited = new Set<number>(), parents = new Int32Array(corners.length).fill(-1);
  let best = Infinity, end = -1;
  for (;;) {
    let current = -1, min = best;
    for (let i=0;i<d.length;i++) if (!visited.has(i) && d[i]!<min) { current=i; min=d[i]!; }
    if (current<0) break;
    visited.add(current);
    const p=corners[current]!, length=min+distance(p,goal);
    if(length < best && visible(p,goal)) { best=length; end=current; }
    for(let i=0;i<d.length;i++){
      const next = min+edges[current]![i]!;
      if(next<d[i]!){ d[i]=next; parents[i]=current; }
    }
  }
  if(end<0)return [];
  const path=[goal];
  for(let j=end;j>=0;j=parents[j]!)path.unshift(corners[j]!);
  return path;
}
export const streetMap = {
  bounds, route:streetRoute,
  slide(p:Waypoint,dx:number,dz:number,r=.23){slide(p,dx,dz,obstacles,r,bounds);},
};
