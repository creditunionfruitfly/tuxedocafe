import layout from '../../data/cafe-layout.json' with { type:'json' };
export interface Box2 { minX: number; maxX: number; minZ: number; maxZ: number }
export const ROOM: Box2 = { minX: -5, maxX: 5, minZ: -5, maxZ: 3 };
function footprint({x,z}:{x:number;z:number},w:number,d:number):Box2 {
  return { minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2 };
}
const {counter,tables,sofa,bin}=layout;
export const STAFF_FURNITURE: readonly Box2[] = [
  footprint(counter,counter.width,counter.depth),
  ...tables.map(t=>footprint(t,1.30,1.30)),
  { minX: 3.2, maxX: 4.2, minZ: -2.7, maxZ: -1.7 },
  { minX: 3.99, maxX: 4.8, minZ: -4.6, maxZ: -3.23 },
  ...tables.flatMap(({x,z})=>[-.95,.95].map(offset=>footprint({x:x+offset,z},.68,.68))),
  footprint(sofa,sofa.width,sofa.depth),
  footprint(bin,bin.radius*2,bin.radius*2),
  { minX: -4.74, maxX: -4.06, minZ: 1.06, maxZ: 1.74 },
  { minX: 4.06, maxX: 4.74, minZ: 1.16, maxZ: 1.84 },
  // Fixed home footprints even while the player carries a bowl.
  { minX: 1.15, maxX: 1.65, minZ: -.95, maxZ: -.45 },
  { minX: 1.65, maxX: 2.15, minZ: -.95, maxZ: -.45 },
];
// The wider staff opening does not expand the patron or resident navigation mesh.
export const FURNITURE:readonly Box2[]=[
  {...STAFF_FURNITURE[0]!,maxX:layout.patronCounterLimit},...STAFF_FURNITURE.slice(1)
];
export function blocked(x: number, z: number, box: Box2, radius: number): boolean {
  const nx = Math.max(box.minX, Math.min(box.maxX, x)); const nz = Math.max(box.minZ, Math.min(box.maxZ, z));
  return (nx - x) ** 2 + (nz - z) ** 2 < radius ** 2;
}
/** Resolve axes separately so a player slides along furniture rather than sticking. */
export function slide(position: { x: number; z: number }, dx: number, dz: number, boxes = FURNITURE, radius = .23, bounds = ROOM): void {
  const x = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, position.x + dx));
  let hit=false;for(const box of boxes)if(blocked(x,position.z,box,radius)){hit=true;break;}
  if (!hit) position.x = x;
  const z = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, position.z + dz));
  hit=false;for(const box of boxes)if(blocked(position.x,z,box,radius)){hit=true;break;}
  if (!hit) position.z = z;
}
