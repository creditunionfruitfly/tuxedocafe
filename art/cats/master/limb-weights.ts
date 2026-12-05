import { smoothstep, type Vec3 } from './sdf.ts';
import { joint, type Rig } from './skeleton.ts';

type Influence = readonly [number, number];
export type LimbWeights = Map<string, Influence[]>;
export const positionKey = (x: number, y: number, z: number) => [x, y, z].map(n => n.toFixed(8)).join(',');

function segmentDistance(p: Vec3, a: Vec3, b: Vec3) {
  const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2];
  const t = Math.max(0, Math.min(1, ((p[0]-a[0])*dx + (p[1]-a[1])*dy + (p[2]-a[2])*dz) /
    Math.max(1e-12, dx*dx+dy*dy+dz*dz)));
  return Math.hypot(p[0]-a[0]-t*dx, p[1]-a[1]-t*dy, p[2]-a[2]-t*dz);
}

/** Continuous axial-to-limb envelopes confined to the shoulder and stifle.
 * Use distances along the actual bent bone chain: the free tibia runs back
 * towards the hock, on the opposite slope to the femur.
 */
export function refineLimbWeights(positions: Float64Array, joints: Uint16Array, weights: Float32Array, rig: Rig): LimbWeights {
  const result: LimbWeights = new Map();
  for (let v = 0; v < positions.length / 3; v++) {
    const x=positions[v*3]!, y=positions[v*3+1]!, z=positions[v*3+2]!;
    const front = z > 0;
    const region = front ? smoothstep(.023,.050,z)*(1-smoothstep(.151,.176,z))
      : smoothstep(.064,.087,-z)*(1-smoothstep(.172,.199,-z));
    const strength = region*smoothstep(.104,.134,y)*(1-smoothstep(.204,.233,y));
    if (strength === 0) continue;
    const prefix = (front ? 'front' : 'hind') + (x >= 0 ? '_L_' : '_R_');
    const chain = (front ? ['scapula','upper','fore','wrist'] : ['hip','thigh','shin','hock']).map(n => prefix+n);
    const p: Vec3 = [x,y,z];
    const distances = chain.slice(0,-1).map((n,i) => segmentDistance(p,joint(rig,n),joint(rig,chain[i+1]!)));
    const radius = .019 + .013*smoothstep(.140,.235,y);
    const distance = Math.min(...distances);
    const across = smoothstep(front ? .238 : .250, front ? .140 : .160, y);
    const side = smoothstep(.001,.030,Math.abs(x));
    const limb = across*side*(1-smoothstep(.40*radius,2.15*radius,distance));
    const scores = new Map<number,number>();
    const axis = rig.index.get(front ? 'spine_05' : 'pelvis')!;
    scores.set(axis, strength*(1-limb));
    const proximity = distances.map(d => 1/(1+(d/.015)**4));
    const sum = proximity.reduce((a,b) => a+b,0);
    for (let k=0; k<3; k++) scores.set(rig.index.get(chain[k]!)!, strength*limb*proximity[k]!/sum);
    for (let k=0; k<4; k++) {
      const j=joints[v*4+k]!;
      scores.set(j,(scores.get(j)??0)+(1-strength)*weights[v*4+k]!);
    }
    const ranked = [...scores].sort((a,b) => b[1]-a[1]);
    const threshold = ranked[4]?.[1] ?? 0;
    const kept = ranked.slice(0,4).map(([j,w]) => [j,w-threshold] as const).filter(([,w]) => w>0);
    const total = kept.reduce((s,[,w]) => s+w,0);
    result.set(positionKey(x,y,z), kept.map(([j,w]) => [j,w/total]));
  }
  return result;
}
