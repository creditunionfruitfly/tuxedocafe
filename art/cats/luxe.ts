/** Resident rest sculpt. All dimensions in the design table are millimetres.
 * The same field is evaluated on the decoded mesh and by the fur phase baker.
 * Topology, chart boundaries, bind matrices and expression indices stay fixed. */
import { BufferAttribute, BufferGeometry, MathUtils, Mesh, SkinnedMesh, Vector3, type Object3D } from 'three';

interface Build {
  stop: number; dome: number; cheek: number; pads: number; brow: number;
  chest: number; waist: number; neck: number; rump: number;
}

const builds: Record<string, Build> = {
  mochi:      { stop: 9,  dome: 3, cheek: 5, pads: 2,   brow: 1.6, chest: 2,  waist: 0,  neck: 1,  rump: 0 },
  waffles:    { stop: 10, dome: 4, cheek: 8, pads: 3.7, brow: 2.1, chest: 7,  waist: 3,  neck: 5,  rump: 2 },
  pepper:     { stop: 8,  dome: 2, cheek: 3, pads: 1.3, brow: 1.4, chest: -1, waist: -3, neck: -1, rump: 0 },
  biscuit:    { stop: 10, dome: 4, cheek: 7, pads: 4,   brow: 2,   chest: 5,  waist: 4,  neck: 3,  rump: 2 },
  clementine: { stop: 11, dome: 5, cheek: 6, pads: 2.2, brow: 1.3, chest: 1,  waist: 1,  neck: 0,  rump: 0 },
  juniper:    { stop: 7,  dome: 2, cheek: 5, pads: 4.4, brow: 2.3, chest: 7,  waist: -5, neck: 4,  rump: 7 },
  pixel:      { stop: 11, dome: 5, cheek: 8, pads: 3.4, brow: 2.4, chest: 9,  waist: 2,  neck: 7,  rump: 3 },
  duchess:    { stop: 8,  dome: 3, cheek: 6, pads: 2.5, brow: 1.9, chest: 3,  waist: 1,  neck: 2,  rump: -1 },
};
export const muzzleRetraction = (id: string) => (builds[id]?.stop ?? 0) / 1000;
const ramp = MathUtils.smoothstep;
function shape(x: number, y: number, z: number) {
  const d = Math.max(0, 1 - x*x - y*y - z*z);
  return d*d;
}

function sculpt(p: Vector3, b: Build, out: Vector3, fur = true) {
  const x = p.x*1000, y = p.y*1000, z = p.z*1000;
  const side = Math.sign(x), a = Math.abs(x);
  let dx = 0, dy = 0, dz = 0;
  if (z > 140 && y > 235) {
    // A shorter maxilla, raised nose, deeper mandible and wider, paired pads.
    // The same compact support carries teeth, lining, jaw and cheek whiskers.
    const snout = ramp(z, 202, 250) * (1 - ramp(y, 293, 314));
    const pad = shape((a-13)/16, (y-291)/15, (z-243)/26);
    const chin = shape(a/19, (y-279)/15, (z-235)/27);
    const bridge = shape(x/13, (y-314)/22, (z-239)/28);
    const nose = shape(a/12, (y-300)/9, (z-253)/11);
    dx += b.pads*pad + 1.5*chin + (b === builds.juniper ? 2 : .9)*nose*ramp(a,0,6);
    dy += 7*snout - 1.6*chin;
    dz += -b.stop*snout + 1.5*pad + 1.6*chin - 1.4*bridge;
    // Separate the alar lobes from the central philtrum and round the nose wings.
    if (b === builds.mochi) {
      // A shallow Cupid's bow between two higher lobes, tapering to a point.
      const leather = ramp(z,245,253) * ramp(y,289,298);
      dy += leather*(.61*shape((a-3.3)/4,(y-303)/7,0) - .48*shape(x/2.8,(y-304)/4,0));
      dx += leather*.25*ramp(y,295,302);
    }
    dz -= .63*shape((a-3.5)/2.8,(y-299)/2.6,(z-252)/4) + .77*shape(a/2,(y-292)/7,(z-247)/9);
    // Forehead and cheek project around the eye. Tuck lid margins gently in
    // the vertical direction, including inner canthi. Both blink targets are
    // re-evaluated in this field so the opposing margins still meet.
    const dome = shape(a/40, (y-343)/28, (z-196)/43);
    const cheek = shape((a-32)/30, (y-304)/44, (z-203)/48);
    const brow = shape((a-20)/24, (y-334)/16, (z-226)/28);
    const lid = shape((a-17)/17, (y-321.5)/12, (z-232)/16);
    const inner = shape((a-10)/8,(y-320)/7,(z-232)/12);
    const jaw = shape((a-26)/29,(y-278)/30,(z-206)/47);
    const smile = shape((a-28)/31,(y-293)/17,(z-210)/43);
    dx += (b.cheek*.63+1) * cheek + a*.092*dome + 1.4*brow*ramp(a,0,18) + 2.6*smile - 4*jaw;
    dy += 3.3*jaw + 1.9*chin;
    dz -= 2.5*jaw;
    dy += b.dome*dome - .29*(y-321.5)*lid - 1.0*inner;
    dz += b.brow*brow + 3.4*cheek + 2.6*dome + .95*lid;
    // Ear pinnae flare at their roots and gently cup at the outer edge.
    const pinna = ramp(y,337,376)*ramp(a,9,25);
    // Draw in the lower ear ledge and fill the temporal fossa between
    // cheek and pinna. Avoid the angular notches of the original shell.
    const base = ramp(a,18,54)*shape(0,(y-330)/28,(z-189)/43);
    const temple = shape((a-34)/20,(y-322)/18,(z-190)/32);
    dx += 3.4*temple - 7.5*base;
    dy += .8*base;
    dx += pinna*(b === builds.pepper ? -4 : b === builds.clementine ? 2 : 1);
    dy += pinna*(b === builds.clementine ? 4 : b === builds.pepper ? 3 : 0);
    dz += pinna*(a-30)*.12;
  }
  const shoulder = shape((a-43)/52,(y-225)/111,(z-93)/97);
  const waist = shape((a-48)/62,(y-204)/115,(z+38)/110);
  const neck = shape((a-33)/47,(y-271)/70,(z-153)/62);
  const haunch = shape((a-32)/80,(y-266)/106,(z+151)/84);
  dx += b.chest*shoulder + b.waist*waist + b.neck*neck + Math.max(0,b.rump)*.39*haunch;
  dy += b.rump*haunch - .5*b.waist*waist;
  dz += b.chest*.6*shape(x/59,(y-202)/66,(z-166)/65);
  if (b === builds.clementine && y<32) {
    const toe = 1-ramp(y,10,32);
    dx += (a-33)*.13*toe;
    dy += y*.12*toe;
  }
  if (fur && b === builds.duchess) {
    // Inflate a continuous envelope instead of extruding per-vertex normals,
    // which can invert narrow triangles inside the thigh and at UV splits.
    const ruff = shape(x/80,(y-227)/88,(z-155)/97);
    const breeches = shape((a-38)/61,(y-159)/99,(z+156)/90);
    const frame = shape((a-37)/37,(y-294)/38,(z-194)/33);
    const plume = (1-ramp(z,-267,-225))*ramp(y,37,113);
    const arc = -321 + .39*(y-137) + .0018*(y-137)*(y-137);
    dx += 12*ruff + 9*breeches + 7*frame + a*plume*.91 + 5*waist;
    dy -= 5*ruff + 3*breeches;
    dz += 14*ruff + .61*(z-arc)*plume - 3*breeches;
  }
  return out.set((x + side*dx*ramp(a,0,12))*.001, (y+dy)*.001, (z+dz)*.001);
}

/** Contact probes are authored in the same rest frame as the mesh. */
export function sculptPoint(id: string, point: Vector3): void {
  const b = builds[id];
  if (b) sculpt(point,b,point);
}

/** Transform the tangent plane with the local differential, preserving smooth
 * normals across UV splits. Never recompute vertex normals per chart. */
export function sculptSurface(id: string, xyz: Float32Array, normal: Float32Array, isFur?: (i:number)=>boolean) {
  const b = builds[id]!;
  const p = new Vector3(), n = new Vector3(), q = new Vector3(), s = new Vector3(), t = new Vector3();
  for (let i=0; i<xyz.length; i+=3) {
    p.fromArray(xyz,i);
    n.fromArray(normal,i);
    const fur = isFur?.(i/3) ?? true;
    sculpt(p,b,q,fur);
    s.set(0,1,0);
    if (Math.abs(n.y)>.9) s.set(1,0,0);
    s.cross(n).normalize().multiplyScalar(.00001);
    t.crossVectors(n,s);
    sculpt(s.add(p),b,s,fur).sub(q);
    sculpt(t.add(p),b,t,fur).sub(q);
    q.toArray(xyz,i);
    n.crossVectors(s,t).normalize().toArray(normal,i);
  }
}

export function sculptResident(root: Object3D, id: string, owned?: Set<{dispose():void}>) {
  const b = builds[id];
  if (!b) return;
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || mesh.geometry.userData.luxe) return;
    const base: BufferGeometry = mesh.geometry;
    const {position, normal} = base.attributes;
    if (!position || !normal) return;
    const material = mesh.material.name;
    const eye = material === 'cat_eye' || material === 'cat_cornea';
    const geo = new BufferGeometry();
    const xyz = new Float32Array(position.count*3), normals = new Float32Array(xyz.length);
    const p = new Vector3(), q = new Vector3();
    for (let i=0;i<position.count;i++) {
      p.fromBufferAttribute(position,i).toArray(xyz,i*3);
      q.fromBufferAttribute(normal,i).toArray(normals,i*3);
    }
    if (eye) {
      // Roll the globe back under the canthi instead of leaving an open gap
      // at three-quarter views. The iris apex remains recessed under the blink.
      for (let i=0;i<xyz.length;i+=3) {
        p.fromArray(xyz,i);
        const x = Math.sign(p.x)*.017, y = .3215;
        const shoulder = ramp(.234-p.z,0,.006);
        p.x += (p.x-x)*(id==='clementine' ? .12 : .18);
        p.y += (p.y-y)*(id==='clementine' ? 0 : .07);
        p.z += (id==='clementine' ? 0 : .001) + shoulder*(id==='clementine' ? .0005 : .00095) + (material==='cat_cornea' ? .00018 : -.00016)*(1-shoulder);
        p.toArray(xyz,i);
        q.fromArray(normals,i);
        q.set(q.x/1.24,q.y/1.10,q.z).normalize().toArray(normals,i);
      }
    } else sculptSurface(id,xyz,normals,i=>material==='cat_fur' && !(base.attributes._surface?.getX(i) ?? 0));
    if (material === 'cat_whisker') {
      const shaftCount = 12, rings = 6, sides = position.count/(shaftCount*rings);
      for (let shaft=0;shaft<shaftCount;shaft++) {
        const first = shaft*rings*sides;
        const side = Math.sign(xyz[3*first]!);
        const curl = Math.sin(shaft*11.7+b.cheek);
        const lift = Math.cos(shaft*4.35+b.brow);
        for (let k=0;k<rings;k++) {

          for (let j=0;j<sides;j++) {
            const i = 3*(first+k*sides+j);
            const u = base.attributes.uv!.getY(i/3);
            p.fromArray(xyz,i);
            p.x += side*(.012*curl+.003)*u;
            p.y += .007*lift*u*u + .002*curl*u;
            p.z -= .011*curl*u*u;
            p.toArray(xyz,i);
          }
        }
      }
    }
    for (const [name, attribute] of Object.entries(base.attributes)) geo.setAttribute(name, attribute);
    geo.setAttribute('position',new BufferAttribute(xyz,3));
    geo.setAttribute('normal',new BufferAttribute(normals,3));
    geo.setIndex(base.index);
    geo.morphTargetsRelative = base.morphTargetsRelative;
    geo.morphAttributes = {...base.morphAttributes};
    if (base.morphAttributes.position && base.morphTargetsRelative) {
      const delta = new Vector3();
      geo.morphAttributes.position = base.morphAttributes.position.map((target,i)=>{
        // Body and kitten mass remain independent additive build controls.
        if (i>=11) return target;
        const offsets = new Float32Array(xyz.length);
        for (let v=0;v<position.count;v++) {
          delta.fromBufferAttribute(target,v);
          if (delta.lengthSq()===0) continue;
          p.fromBufferAttribute(position,v);
          sculpt(delta.add(p),b,delta).sub(sculpt(p,b,q));
          if (i<2) delta.y += .00055*MathUtils.clamp(delta.y/.002,-1,1);
          delta.toArray(offsets,3*v);
        }
        const next = new BufferAttribute(offsets,3);
        next.name = target.name;
        return next;
      });
    }
    if (mesh instanceof SkinnedMesh && (mesh.name==='cat_eye_L' || mesh.name==='cat_eyes')) {
      const head = mesh.skeleton.bones.findIndex(bone=>bone.name==='head');
      if (head >= 0) socket(geo,head);
    }
    geo.userData.luxe = true;
    geo.userData.resident = id;
    mesh.geometry = geo;
    owned?.add(geo);
  });
}

/** Small rigid pocket separator between the two recessed orbits, batched
 * into a globe draw. Prevents grazing views through BOTH lid apertures. */
function socket(geo: BufferGeometry, head: number) {
  const count = geo.attributes.position!.count;
  const points = [0,.305,.201,0,.334,.201,0,.329,.232,0,.305,.232];
  const tris = [0,1,2,0,2,3];
  const total = count+points.length/3;
  for (const [key, attribute] of Object.entries(geo.attributes)) {
    const size = attribute.itemSize;
    const data = key==='skinIndex' ? new Uint16Array(total*size) : new Float32Array(total*size);
    for (let i=0;i<count;i++) for (let k=0;k<size;k++) data[i*size+k]=attribute.getComponent(i,k);
    if (key==='position') data.set(points,count*size);
    for (let i=count;i<total;i++) {
      if (key==='normal'||key==='skinWeight') data[i*size]=1;
      if (key==='skinIndex') data[i*size]=head;
      if (key==='uv') data[i*size]=-1;
    }
    geo.setAttribute(key,new BufferAttribute(data,size));
  }
  geo.setIndex([...geo.index!.array,...tris.map(i=>count+i),...tris.reverse().map(i=>count+i)]);
}
