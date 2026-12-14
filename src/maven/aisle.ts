import rules from '../../data/maven-shift.json' with { type:'json' };
import { blocked, STAFF_FURNITURE, ROOM } from '../scenes/collision.ts';
import { bakeNavigation, route, type Passage, type Waypoint } from '../scenes/navigation.ts';
import { FIXED_STEP } from '../core/loop.ts';
import { wrap } from '../cats/mover.ts';

const { radius, aisle } = rules;
export const distance = (a:Waypoint,b:Waypoint) => Math.hypot(b.x-a.x,b.z-a.z);
export const heading = (a:Waypoint,b:Waypoint) => Math.atan2(b.x-a.x,b.z-a.z);

/** The bar has a recessed back wall. Only staff use this graph. */
export function staffFloor(x:number,z:number,r=radius):boolean {
  if (x<ROOM.minX+r || x>ROOM.maxX-r || z>ROOM.maxZ-r || z<aisle.minZ+r) return false;
  if (z<aisle.maxZ+r && (x<aisle.minX+r || x>aisle.maxX-r)) return false;
  for (const box of STAFF_FURNITURE) if (blocked(x,z,box,r)) return false;
  return true;
}

let graph:ReturnType<typeof bakeNavigation>|undefined;
export function staffRoute(from:Waypoint,to:Waypoint,allowed?:Passage):Waypoint[] {
  if (allowed && !allowed(to,to)) return [];
  // A 4 cm sample chord on a 25 cm corner can cut in by 0.8 mm.
  // Plan with a 1 mm margin so the interpolated footprint stays outside too.
  graph ??= bakeNavigation((x,z)=>staffFloor(x,z,radius+.001),Math.floor(aisle.minZ*4)/4);
  return route(from,to,allowed,radius,graph);
}

/** Exact swept disc test. A newly occupied start can still retreat, never advance into contact. */
export function misses(ax:number,az:number,bx:number,bz:number,p:Waypoint,r:number):boolean {
  const dx=bx-ax,dz=bz-az,x=p.x-ax,z=p.z-az;
  if (Math.abs(x)>r+Math.abs(dx) || Math.abs(z)>r+Math.abs(dz)) return true;
  const length=dx*dx+dz*dz, along=x*dx+z*dz;
  if (along<=0 && length>0) return true;
  const t=Math.min(1,along/(length||1));
  return (x-t*dx)**2+(z-t*dz)**2 >= r*r-1e-10;
}

// The walker turns in place, walks a segment, then faces the actual prop.
// Quantize each phase separately to match the fixed step, even on a long detour.
const ticks = (seconds:number) => Math.ceil(seconds/FIXED_STEP-1e-8);
export function travelTime(from:Waypoint,yaw:number,path:readonly Waypoint[],face:number):number {
  let count=0;
  for (const p of path) {
    const d=distance(from,p);
    if (d<1e-7) continue;
    const angle=heading(from,p);
    count+=ticks(Math.abs(wrap(angle-yaw))/rules.turnRate)+ticks(d/rules.speed);
    from=p; yaw=angle;
  }
  return (count+ticks(Math.abs(wrap(face-yaw))/rules.turnRate))*FIXED_STEP;
}
