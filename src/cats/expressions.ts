import { Mesh, type Object3D } from 'three';
import { optionalAssetUrl } from '../core/assets.ts';

type Curve = [number, number][];
type Cue = { durationS: number; curves: Record<string, Curve> };
export type Expressions = { clips: Record<string, Cue>; expressions: (Cue & {name:string})[] };

export async function loadExpressions(): Promise<Expressions | null> {
  const url = optionalAssetUrl('art/cats/cat_expressions.json');
  if (!url) return null;
  try {
    const response = await fetch(url);
    return response.ok ? await response.json() : null;
  } catch { return null; }
}

function sample(keys: Curve, time: number) {
  let lo = 0, hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid]![0] <= time) lo = mid; else hi = mid;
  }
  const [a,x] = keys[lo]!, [b,y] = keys[hi]!;
  return time <= a ? x : time >= b ? y : x + (y - x) * (time - a) / (b - a);
}

/** Bone animation and archived expression curves share a clip clock. Keep build
 * weights out of this list so rewinding an expression cannot change a body. */
export function bindExpressions(root: Object3D, data: Expressions | null) {
  const cues = new Map(Object.entries(data?.clips ?? {}));
  for (const cue of data?.expressions ?? []) cues.set(cue.name, cue);
  const names = new Set(['blink_L','blink_R']);
  for (const cue of cues.values()) for (const name of Object.keys(cue.curves)) names.add(name);
  const targets: {weights: number[]; index: number; name: string; lid: boolean}[] = [];
  root.traverse(node => {
    if (!(node instanceof Mesh) || !node.morphTargetInfluences) return;
    for (const name of names) {
      const index = node.morphTargetDictionary?.[name];
      if (index !== undefined) targets.push({weights:node.morphTargetInfluences,index,name,lid:name.startsWith('blink_')});
    }
  });
  return (name:string | null, time:number, blink=0, weight=1) => {
    const cue = name ? cues.get(name) : undefined;
    for (const target of targets) {
      const keys = cue?.curves[target.name];
      target.weights[target.index] = Math.max(target.lid ? blink : 0, keys?.length ? sample(keys,time) * weight : 0);
    }
  };
}
