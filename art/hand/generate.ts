import { Document, Accessor } from '@gltf-transform/core';
import { BufferGeometry, Float32BufferAttribute, Quaternion, Vector3, Uint16BufferAttribute } from 'three';
import { io, inverseBindMatrices, primitive, saveAsset } from '../../tools/art/gltf.ts';
import { ASSET_TRIANGLE_CAPS } from '../../tools/art/triangle-budgets.ts';
import { createHandMaterials } from '../../tools/art/materials.ts';

type Point = [number, number, number];
type Four = [number, number, number, number];
const bell = (d: number, width: number) => Math.exp(-((d / width) ** 2));
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const profile = (t: number) => (1 - .17 * t) * Math.sqrt(Math.max(.009, 1 - Math.max(0, (t - .865) / .135) ** 2))
  + .08 * bell(t - .43, .065) + .055 * bell(t - .75, .052);
const names = ['thumb', 'index', 'middle', 'ring', 'little'];

/** Sewn indexed surfaces; palm and digits share their boundary vertices. */
class Surface {
  points: number[] = []; uvs: number[] = []; joints: number[] = []; weights: number[] = []; faces: number[] = [];
  vertex(p: Point, uv: [number, number], joints: Four = [0, 0, 0, 0], weights: Four = [1, 0, 0, 0]) {
    const id = this.points.length / 3;
    this.points.push(...p); this.uvs.push(...uv); this.joints.push(...joints); this.weights.push(...weights); return id;
  }
  point(id: number): Point { return this.points.slice(id * 3, id * 3 + 3) as Point; }
  weight(id: number, joints: Four, weights: Four) { this.joints.splice(id * 4, 4, ...joints); this.weights.splice(id * 4, 4, ...weights); }
  tri(a: number, b: number, c: number) { if (a !== b && b !== c && a !== c) this.faces.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, d); this.tri(b, c, d); }
  bridge(a: number[], b: number[]) { for (let i = 0; i < a.length; i++) this.quad(a[i]!, a[(i + 1) % a.length]!, b[(i + 1) % b.length]!, b[i]!); }
  cap(loop: number[]) {
    const mean = loop.map(i => this.point(i)).reduce((a, b) => a.map((v, i) => v + b[i]! / loop.length) as Point, [0, 0, 0] as Point);
    const first = loop[0]!, center = this.vertex(mean, [.5, .5], this.joints.slice(first * 4, first * 4 + 4) as Four, this.weights.slice(first * 4, first * 4 + 4) as Four);
    for (let i = 0; i < loop.length; i++) this.tri(center, loop[i]!, loop[(i + 1) % loop.length]!);
  }
  geometry(expectedComponents = 1) {
    const edges = new Map<string, { face: number; direction: number }[]>();
    for (let f = 0; f < this.faces.length / 3; f++) for (let e = 0; e < 3; e++) {
      const a = this.faces[f * 3 + e]!, b = this.faces[f * 3 + (e + 1) % 3]!, key = `${Math.min(a, b)}:${Math.max(a, b)}`;
      const list = edges.get(key) ?? []; list.push({ face: f, direction: a < b ? 1 : -1 }); edges.set(key, list);
    }
    for (const edge of edges.values()) if (edge.length !== 2) throw new Error(`Hand surface has open/nonmanifold edge (${edge.length} faces)`);
    const adjacency = Array.from({ length: this.faces.length / 3 }, () => [] as [number, number][]);
    for (const [a, b] of edges.values()) {
      adjacency[a!.face]!.push([b!.face, a!.direction === b!.direction ? -1 : 1]); adjacency[b!.face]!.push([a!.face, a!.direction === b!.direction ? -1 : 1]);
    }
    const signs = new Int8Array(adjacency.length); let components = 0;
    for (let seed = 0; seed < signs.length; seed++) {
      if (signs[seed]) continue; components++; signs[seed] = 1; const queue = [seed], component: number[] = [];
      for (let q = 0; q < queue.length; q++) {
        const f = queue[q]!; component.push(f);
        for (const [next, sign] of adjacency[f]!) if (!signs[next]) { signs[next] = signs[f]! * sign; queue.push(next); }
      }
      let volume = 0;
      for (const f of component) {
        const a = new Vector3(...this.point(this.faces[f * 3]!)), b = new Vector3(...this.point(this.faces[f * 3 + 1]!)), c = new Vector3(...this.point(this.faces[f * 3 + 2]!));
        volume += a.dot(b.cross(c)) * signs[f]!;
      }
      for (const f of component) if (signs[f]! * volume < 0) [this.faces[f * 3 + 1], this.faces[f * 3 + 2]] = [this.faces[f * 3 + 2]!, this.faces[f * 3 + 1]!];
    }
    if (components !== expectedComponents) throw new Error(`Hand surface has ${components} components; expected ${expectedComponents}`);
    const geo = new BufferGeometry(); geo.setIndex(this.faces); geo.setAttribute('position', new Float32BufferAttribute(this.points, 3));
    geo.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2)); geo.setAttribute('skinIndex', new Uint16BufferAttribute(this.joints, 4));
    geo.setAttribute('skinWeight', new Float32BufferAttribute(this.weights, 4)); geo.computeVertexNormals(); return geo;
  }
}

export async function makeHand() {
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('Patron first-person arm');
  const wrist = doc.createNode('wrist'); const joints = [wrist], worlds: Point[] = [[0, 0, 0]];
  const centers = [-.028, -.0085, .011, .030], radii = [.0091, .0095, .0090, .0074], bases = [.080, .087, .081, .066], lengths = [.071, .079, .074, .059];
  const digits = [
    { start: new Vector3(-.043, 0, .036), direction: new Vector3(-.74, 0, .673).normalize(), length: .062, radius: .0108 },
    ...centers.map((x, i) => ({ start: new Vector3(x, 0, bases[i]!), direction: new Vector3((i - 1.5) * .025, 0, 1).normalize(), length: lengths[i]!, radius: radii[i]! })),
  ];
  for (let f = 0; f < digits.length; f++) {
    const digit = digits[f]!; let parent = wrist;
    for (let k = 0; k < 3; k++) {
      const world = digit.start.clone().addScaledVector(digit.direction, [0, .43, .75][k]! * digit.length), node = doc.createNode(`${names[f]}_${k + 1}`), previous = worlds[joints.indexOf(parent)]!;
      node.setTranslation(world.clone().sub(new Vector3(...previous)).toArray()); parent.addChild(node); joints.push(node); worlds.push(world.toArray()); parent = node;
    }
  }
  // Keep wrist and all 15 phalanges in the first 16 slots. Ancestors use
  // translation-only binds so that the Engine can solve either handedness.
  const arm = doc.createNode('upper_arm').setTranslation([0, 0, -.56]);
  const elbow = doc.createNode('elbow').setTranslation([0, 0, .30]);
  const twist = doc.createNode('forearm_twist').setTranslation([0, 0, .13]);
  scene.addChild(arm); arm.addChild(elbow); elbow.addChild(twist); twist.addChild(wrist.setTranslation([0, 0, .13]));
  joints.push(arm, elbow, twist); worlds.push([0, 0, -.56], [0, 0, -.26], [0, 0, -.13]);
  for (const [f, digit] of digits.entries()) {
    const pad = digit.start.clone().addScaledVector(digit.direction, digit.length * .9);
    pad.y = -digit.radius * .75;
    const tip = doc.createNode(`${names[f]}_tip`).setTranslation(pad.clone().sub(new Vector3(...worlds[3 + f * 3]!)).toArray());
    joints[3 + f * 3]!.addChild(tip); joints.push(tip); worlds.push(pad.toArray());
  }
  const palm = doc.createNode('palm_contact').setTranslation([0, -.012, .05]);
  wrist.addChild(palm); joints.push(palm); worlds.push(palm.getTranslation());
  const skin = doc.createSkin('Articulated arm and finger pads').setSkeleton(arm).setInverseBindMatrices(doc.createAccessor().setBuffer(buffer).setType(Accessor.Type.MAT4!).setArray(inverseBindMatrices(worlds)));
  joints.forEach(n => skin.addJoint(n)); const surface = new Surface(), nails = new Surface(), cloth = new Surface();
  const columns: { x: number; z: number; y: number }[] = [], fingerColumns: number[][] = [];
  for (let f = 0; f < 4; f++) {
    const indices: number[] = [];
    for (let i = 0; i <= 12; i++) {
      const angle = i / 12 * Math.PI; indices.push(columns.length);
      columns.push({ x: centers[f]! - Math.cos(angle) * radii[f]!, z: bases[f]! + Math.sin(angle) * .002, y: i === 0 || i === 12 ? 0 : Math.sin(angle) * radii[f]! * .88 });
    }
    fingerColumns.push(indices);
    if (f < 3) columns.push({ x: (centers[f]! + radii[f]! + centers[f + 1]! - radii[f + 1]!) / 2, z: Math.min(bases[f]!, bases[f + 1]!) - .009, y: .005 });
  }
  const rows = [0, .012, .025, .040, .055, .061, .065, .069, .072, .075, .078, .081, .084, .087], top: number[][] = [], bottom: number[][] = [];
  for (let r = 0; r < rows.length; r++) {
    const t = rows[r]! / .087, width = [.025, .029, .034, .038, .040, .040, .040, .040, .040, .0398, .0395, .039, .0385, .038][r]!; top[r] = []; bottom[r] = [];
    for (let c = 0; c < columns.length; c++) {
      const col = columns[c]!, u = (col.x + .0371) / .0745, x = r === rows.length - 1 ? col.x : (u - .5) * width * 2, z = rows[r]! + (col.z - .087) * t ** 2;
      const roundness = Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 2));
      const ridge = centers.reduce((sum, center, i) => {
        const tendon = bell(x - center * (.48 + .52 * t), .0026) * .0008;
        const knuckle = bell(x - center, .007) * bell(z - bases[i]! + .006, .009) * .0038;
        return sum + tendon * t + knuckle;
      }, 0);
      const thenar = .0042 * bell(x + .021, .014) * bell(z - .032, .024);
      const heel = .0024 * bell(x - .022, .011) * bell(z - .039, .032);
      const dorsal = (.004 + .009 * roundness + ridge) * (1 - t ** 8) + col.y * t ** 8;
      const volar = -((.004 + .008 * roundness + thenar + heel) * (1 - t ** 8) + col.y * t ** 8);
      top[r]![c] = surface.vertex([x, dorsal, z], [u, z * 8]); bottom[r]![c] = dorsal === 0 && volar === 0 ? top[r]![c]! : surface.vertex([x, volar, z], [u, z * 8]);
      if (r && c) { surface.quad(top[r - 1]![c - 1]!, top[r - 1]![c]!, top[r]![c]!, top[r]![c - 1]!); surface.quad(bottom[r - 1]![c - 1]!, bottom[r - 1]![c]!, bottom[r]![c]!, bottom[r]![c - 1]!); }
    }
  }
  const last = rows.length - 1, edge = columns.length - 1;
  const thumbLow = surface.vertex(new Vector3(...surface.point(top[2]![0]!)).lerp(new Vector3(...surface.point(bottom[2]![0]!)), .5).toArray(), [0, .2]);
  const thumbHigh = surface.vertex(new Vector3(...surface.point(top[4]![0]!)).lerp(new Vector3(...surface.point(bottom[4]![0]!)), .5).toArray(), [0, .5]);
  for (let r = 0; r < last; r++) {
    surface.quad(top[r]![edge]!, top[r + 1]![edge]!, bottom[r + 1]![edge]!, bottom[r]![edge]!);
    if (r >= 2 && r < 4) continue;
    surface.cap([...new Set([top[r]![0]!, top[r + 1]![0]!, ...(r === 1 ? [thumbLow] : []), bottom[r + 1]![0]!, bottom[r]![0]!, ...(r === 4 ? [thumbHigh] : [])])]);
  }
  for (let f = 0; f < 3; f++) {
    const a = fingerColumns[f]!.at(-1)!, b = fingerColumns[f + 1]![0]!;
    for (let c = a; c < b; c++) surface.quad(top[last]![c]!, top[last]![c + 1]!, bottom[last]![c + 1]!, bottom[last]![c]!);
  }
  const thumbLoop = [top[2]![0]!, top[3]![0]!, top[4]![0]!, thumbHigh, bottom[4]![0]!, bottom[3]![0]!, bottom[2]![0]!, thumbLow];
  for (let f = 0; f < digits.length; f++) {
    const digit = digits[f]!, joint = 1 + f * 3, side = new Vector3(digit.direction.z, 0, -digit.direction.x);
    let previous = f === 0 ? thumbLoop : [...fingerColumns[f - 1]!.map(c => top[last]![c]!), ...fingerColumns[f - 1]!.slice(1, -1).reverse().map(c => bottom[last]![c]!)];
    const web = previous.map(id => new Vector3(...surface.point(id)));
    previous.forEach(id => surface.weight(id, [0, joint, 0, 0], [.8, .2, 0, 0])); const count = previous.length;
    for (let ring = 1; ring <= 24; ring++) {
      const t = 1 - (1 - ring / 24) ** 1.22, distance = digit.length * t;
      const radius = digit.radius * profile(t), center = digit.start.clone().addScaledVector(digit.direction, distance), loop: number[] = [];
      const segment = t < .51 ? 0 : t < .83 ? 1 : 2;
      const blend = segment === 2 ? 0 : clamp((t - (segment ? .67 : .35)) / .16);
      for (let i = 0; i < count; i++) {
        const angle = (f ? 1 : .75) * Math.PI - i / count * Math.PI * 2;
        const p = center.clone().addScaledVector(side, Math.cos(angle) * radius);
        const pad = .0011 * bell(t - .865, .078) - .00065 * (bell(t - .44, .023) + bell(t - .75, .018));
        const cuticle = .00048 * bell(distance - digit.length + .015, .0017) * Math.max(0, Math.sin(angle)) ** 4;
        p.y = Math.sin(angle) * (radius * .88 + (Math.sin(angle) < 0 ? pad : cuticle));
        if (!f) p.lerp(web[i]!, (1 - clamp(t / .29)) ** 2);
        loop.push(surface.vertex(p.toArray(), [i / count, distance * 8], [joint + segment, Math.min(joint + 2, joint + segment + 1), 0, 0], [1 - blend, blend, 0, 0]));
      }
      surface.bridge(previous, loop); previous = loop;
    }
    const tip = surface.vertex(digit.start.clone().addScaledVector(digit.direction, digit.length + .0008).toArray(), [.5, digit.length * 8], [joint + 2, 0, 0, 0]);
    for (let i = 0; i < previous.length; i++) surface.tri(previous[i]!, previous[(i + 1) % previous.length]!, tip);
    const nailCenter = digit.start.clone().addScaledVector(digit.direction, digit.length - .0085); nailCenter.y = 0; let nailPrevious: number[] | undefined;
    for (let ring = 0; ring <= 6; ring++) {
      const latitude = -Math.PI / 2 + (ring + .15) / 6.3 * Math.PI, loop: number[] = [];
      for (let i = 0; i < 16; i++) {
        const angle = i / 16 * Math.PI * 2, lateral = Math.cos(angle) * Math.cos(latitude) * digit.radius * .49;
        const p = nailCenter.clone().addScaledVector(side, lateral).addScaledVector(digit.direction, Math.sin(angle) * Math.cos(latitude) * .0065);
        const along = p.clone().sub(digit.start).dot(digit.direction) / digit.length;
        const radius = digit.radius * profile(along);
        p.y = Math.sqrt(Math.max(0, radius ** 2 - lateral ** 2)) * .88 + .00025 + Math.sin(latitude) * .00035;
        loop.push(nails.vertex(p.toArray(), [.5 + Math.cos(angle) * Math.cos(latitude) * .5, .5 + Math.sin(angle) * Math.cos(latitude) * .5], [joint + 2, 0, 0, 0]));
      }
      if (nailPrevious) nails.bridge(nailPrevious, loop); else nails.cap(loop); nailPrevious = loop;
    }
    nails.cap(nailPrevious!);
  }
  const wristLoop = [...top[0]!, ...bottom[0]!.slice().reverse()]; let previous = wristLoop;
  // The twist joint shares rotation with the elbow across the forearm.
  const bindArm = (mesh: Surface, p: Point, uv: [number, number]) => {
    const d = -p[2], wrist = 1 - clamp((d - .028) / .099);
    const upper = clamp((d - .211) / .11), elbowWeight = clamp((d - .13) / .103) * (1 - upper);
    return mesh.vertex(p, uv, [0, 18, 17, 16], [wrist, 1 - wrist - upper - elbowWeight, elbowWeight, upper]);
  };
  for (let r = 1; r <= 10; r++) {
    const t = r / 10, z = -.19 * t, width = .025 + .014 * Math.sin(t * Math.PI * .55), depth = .014 + .017 * Math.sin(t * Math.PI * .53), loop: number[] = [];
    for (let i = 0; i < wristLoop.length; i++) {
      const p = surface.point(wristLoop[i]!), a = Math.atan2(p[1] / .014, p[0] / .025), blend = Math.min(1, t * 4);
      const bone = .0028 * bell(t - .11, .12) * bell(Math.cos(a) - 1, .18);
      loop.push(bindArm(surface, [p[0] * width / .025 * (1 - blend) + Math.cos(a) * (width + bone) * blend,
        p[1] * depth / .014 * (1 - blend) + Math.sin(a) * depth * blend, z], [i / wristLoop.length, z * 8]));
    }
    surface.bridge(previous, loop); previous = loop;
  }
  surface.cap(previous);
  let clothPrevious: number[] | undefined, clothFirst: number[] | undefined;
  for (let r = 0; r <= 30; r++) {
    const t = r < 5 ? r * .011 : .055 + (r - 5) / 25 * .945, z = -.134 - .366 * t;
    const width = .042 + .014 * t, depth = .035 + .016 * t, loop: number[] = [];
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * Math.PI * 2;
      const cuff = [.0003, .0021, .0024, .001, -.0003][r];
      const fold = cuff ?? .002 * Math.cos(a * 5 + t * 8) + .0045 * bell(t - .34, .18) * Math.cos(t * 61 + 2.6 * Math.sin(a));
      loop.push(bindArm(cloth, [Math.cos(a) * (width + fold), Math.sin(a) * (depth + fold), z], [i / 48 * 2, t * 3.6]));
    }
    if (clothPrevious) cloth.bridge(clothPrevious, loop); else clothFirst = loop; clothPrevious = loop;
  }
  const inner = (outer: number[]) => outer.map(i => {
    const p = cloth.point(i);
    return bindArm(cloth, [p[0] * .91, p[1] * .91, p[2]], [.5, .5]);
  });
  const innerFront = inner(clothFirst!), innerBack = inner(clothPrevious!);
  cloth.bridge(clothFirst!, innerFront);
  // Follow the elbow on the sleeve's inside as well as its outside.
  let lining = innerFront;
  for (const depth of [.2, .24, .28, .32]) {
    const next = innerFront.map((id, i) => bindArm(cloth, new Vector3(...cloth.point(id)).lerp(new Vector3(...cloth.point(innerBack[i]!)), (depth - .134) / .366).toArray(), [.5, .5]));
    cloth.bridge(lining, next); lining = next;
  }
  cloth.bridge(lining, innerBack); cloth.bridge(innerBack, clothPrevious!);
  const materials = await createHandMaterials(doc);
  materials.skin!.setRoughnessFactor(.91).setNormalScale(.38);
  materials.sleeve!.setRoughnessFactor(.97).setNormalScale(.66);
  materials.nails!.setRoughnessFactor(.49).setNormalScale(.078);
  for (const [name, source, material] of [['skin', surface, materials.skin], ['sleeve', cloth, materials.sleeve], ['nails', nails, materials.nails]] as const) {
    const geo = source.geometry(name === 'nails' ? 5 : 1);
    const prim = primitive(doc, geo).setMaterial(material!);
    const colors = new Float32Array(source.points.length);
    for (let id = 0; id < colors.length / 3; id++) {
      const [x, y, z] = source.point(id);
      const flush = .13 * bell(z - .081, .012) + .18 * bell(z - .145, .022) + .10 * bell(x + .08, .012);
      const hem = 1 - .26 * bell(z + .148, .002);
      const lunula = bell(source.uvs[id * 2 + 1]! - .1, .09);
      if (name === 'skin') colors.set([1, 1 - flush, 1 - flush * (y > 0 ? .86 : .66)], id * 3);
      else if (name === 'sleeve') colors.set([hem, hem, hem], id * 3);
      else colors.set([1, .88 + .12 * lunula, .9 + .1 * lunula], id * 3);
    }
    prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setBuffer(buffer).setArray(colors));
    scene.addChild(doc.createNode(name).setSkin(skin).setMesh(doc.createMesh(name).addPrimitive(prim))); geo.dispose();
  }
  // Thumb opposition, then flexion for each ray. Cup and leash grips retain
  // a larger opening on the radial side. Distal flexion follows the PIP.
  const poses = {
    open: [0, .04, .04, .04, .06, .08], relaxed: [.18, .22, .24, .31, .39, .46],
    stroke: [.23, .24, .1, .12, .14, .18], scratch: [.34, .3, .78, .83, .76, .64],
    rub: [.29, .28, .21, .24, .42, .48], grab: [.84, .69, 1.14, 1.19, 1.2, 1.22],
    point: [.67, .58, .03, 1.04, 1.11, 1.18], cup: [.66, .48, .61, .63, .72, .79],
    wand: [.9, .68, .89, 1.16, 1.19, 1.13], leash_grip: [.71, .69, .97, 1.06, 1.08, 1.14],
  };
  for (const [pose, curls] of Object.entries(poses)) {
    const animation = doc.createAnimation(`hand.${pose}`), times = doc.createAccessor().setBuffer(buffer).setType(Accessor.Type.SCALAR!).setArray(new Float32Array([0, .3]));
    for (let i = 1; i <= 15; i++) {
      const ray = Math.floor((i - 1) / 3), segment = (i - 1) % 3;
      const angle = curls[ray + 1]! * (pose === 'scratch' ? [.36, 1.35, .94] : [.87, 1.13, .71])[segment]!;
      const rot = new Quaternion().setFromAxisAngle(ray ? new Vector3(1, 0, 0) : new Vector3(.673, 0, .74).normalize(), angle);
      if (i === 1) rot.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), curls[0]! * 1.45));
      const q = rot.toArray();
      const output = doc.createAccessor().setBuffer(buffer).setType(Accessor.Type.VEC4!).setArray(new Float32Array([...q, ...q])), sampler = doc.createAnimationSampler().setInput(times).setOutput(output).setInterpolation('LINEAR');
      animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(joints[i]!).setTargetPath('rotation').setSampler(sampler));
    }
  }
  const path = 'public/assets/art/hand.glb';
  const stats = await saveAsset(doc, path, ASSET_TRIANGLE_CAPS.hand);
  const exported = (await io.read(path)).getRoot();
  const rig = exported.listSkins()[0]!.listJoints();
  if (stats.triangles < 14000 || joints.some((node, i) => rig[i]?.getName() !== node.getName())
    || Object.keys(poses).some(pose => !exported.listAnimations().some(a => a.getName() === `hand.${pose}` && a.listChannels().length === 15))) {
    throw new Error('Hand export lost surface resolution, joint order, anchors or poses');
  }
  return stats;
}
