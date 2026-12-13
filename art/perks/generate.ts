import { Document, type Node, type Material } from '@gltf-transform/core';
import { BoxGeometry, CatmullRomCurve3, Color, CylinderGeometry, Float32BufferAttribute, LatheGeometry, Quaternion, SphereGeometry, TorusGeometry, TubeGeometry, Uint16BufferAttribute, Vector2, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { half } from '../../tools/art/entry.ts';
import { inverseBindMatrices, primitive, saveAsset } from '../../tools/art/gltf.ts';
import { createCafeMaterials } from '../../tools/art/materials.ts';
import { checkPerks } from '../../tools/art/check-perks.ts';
import builds from '../../data/cat-builds.json' with { type: 'json' };

type V = [number, number, number];
const zero: V = [0, 0, 0];
const oval = (x: number, y: number, z: number) => new SphereGeometry(1, 20, 12).scale(x, y, z);
const rod = (r: number, length: number) => new CylinderGeometry(r, r, length, 24).rotateX(Math.PI / 2);
const ring = (r: number, thickness: number) => new TorusGeometry(r, thickness, 10, 36);
const tube = (r: number, ...points: V[]) => new TubeGeometry(new CatmullRomCurve3(points.map(p => new Vector3(...p))), 28, r, 8);
const pottery = (...points: [number, number][]) => new LatheGeometry(points.map(p => new Vector2(...p)), 64);

export async function makePerks() {
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('Perk counter');
  const palette = await createCafeMaterials(doc);
  const tint = (name: string, color: string, source = 'cream') => {
    const mat = palette[source]!.clone().setName(name);
    const {r,g,b} = new Color(color);
    mat.setBaseColorFactor([r,g,b,1]);
    if (source === 'cream') mat.setRoughnessFactor(.36).setNormalScale(.08);
    return mat;
  };
  const glaze = tint('Porcelain', '#fff5dc'), gold = tint('Brushed gold', '#ffcf69', 'brass');
  const mint = tint('Celadon', '#50b9af'), espresso = tint('Crema', '#b76832'), black = tint('Ink', '#232537');
  const linen = tint('Natural linen', '#fff3cd', 'upholstery'), coral = tint('Sunset canvas', '#ff7868', 'upholstery');
  const teal = tint('Lagoon webbing', '#119083', 'upholstery'), leaf = tint('Catmint', '#80c657', 'upholstery');
  const light = tint('Ruby lens', '#ff214d').setEmissiveFactor([1, .005, .021]);
  const steam = tint('Steam', '#fffffe').setAlphaMode('BLEND').setBaseColorFactor([1, 1, 1, .23]);
  const node = (parent: Node | null, name: string, p: V = zero) => {
    const n = doc.createNode(name).setTranslation(p);
    (parent ?? scene).addChild(n);
    return n;
  };
  const family = (id: string, grip: V, pose: string) => {
    const root = node(null, id).setExtras({ handPose: 'hand.' + pose });
    const socket = node(root, id + '_grip', grip);
    // Child offset keeps the socket independent from mesh quantization.
    const body = node(socket, id + '_body', [-grip[0], -grip[1], -grip[2]]);
    return { root, body, clip: doc.createAnimation('perk.' + id) };
  };
  const pieces = new Map<Node, Map<Material, BufferGeometry[]>>();
  function part(parent: Node, mat: Material, shape: BufferGeometry, p: V = zero) {
    if (!pieces.has(parent)) pieces.set(parent, new Map());
    const meshes = pieces.get(parent)!;
    if (!meshes.has(mat)) meshes.set(mat, []);
    meshes.get(mat)!.push(shape.translate(...p));
  }
  const times = doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(new Float32Array([0, .5, 1, 1.5, 2]));
  function swing(clip: ReturnType<Document['createAnimation']>, target: Node, axis: V, ...angles: number[]) {
    const rotations = angles.flatMap(a => new Quaternion().setFromAxisAngle(new Vector3(...axis), a).toArray());
    const keys = doc.createAccessor().setBuffer(buffer).setType('VEC4').setArray(new Float32Array(rotations));
    const sampler = doc.createAnimationSampler().setInput(times).setOutput(keys);
    clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setSampler(sampler).setTargetNode(target).setTargetPath('rotation'));
  }
  {
    const { root, body, clip } = family('coffee', [.073, .05, 0], 'cup');
    part(body, mint, pottery([0,0],[.034,0],[.067,.004],[.084,.012],[.084,.015],[.075,.014],[.043,.007],[0,.007]));
    part(body, gold, ring(.082,.0008).rotateX(Math.PI / 2), [0,.015,0]);
    part(body, glaze, pottery([0,.007],[.025,.007],[.026,.012],[.034,.017],[.044,.032],[.048,.06],[.047,.071],[.044,.071],[.041,.039],[.027,.017],[0,.017]));
    part(body, glaze, tube(.005,[.045,.058,0],[.066,.063,0],[.073,.05,0],[.064,.033,0],[.041,.029,0]));
    part(body, mint, ring(.047,.0014).rotateX(Math.PI/2), [0,.061,0]);
    part(body, espresso, new CylinderGeometry(.044,.043,.003,56), [0,.065,0]);
    // Rosetta of poured milk, curling from the center toward the far rim.
    for (let i = 0; i < 5; i++) for (const s of [-1,1]) {
      part(body, glaze, oval(.014 - i*.0016,.00065,.0036).rotateY(-s*.45), [s*(.011 - i*.0013),.0667,.014-i*.0066]);
    }
    part(body, glaze, tube(.0012,[0,.067,-.027],[0,.067,.005],[.002,.067,.019],[.011,.067,.026]));
    part(body, gold, oval(.009,.002,.014).rotateY(.34), [-.063,.012,-.028]);
    part(body, gold, tube(.0022,[-.06,.012,-.017],[-.054,.015,.002],[-.042,.018,.047],[-.033,.022,.076]));
    const vapor = node(root,'coffee_steam',[0,.067,0]);
    for (const s of [-1,0,1]) part(vapor, steam, tube(.0013,[s*.012,0,0],[s*.014-.004,.024,.007],[s*.013+.006,.049,0],[s*.014,.069+s*.008,-.009]));
    swing(clip,vapor,[0,0,1],0,.15,0,-.18,0);
  }
  {
    const { root, body, clip } = family('catnip', [0,.045,0], 'grab');
    // Open gusseted pouch with a hinged envelope closure.
    for (const s of [-1,1]) {
      part(body, teal, new BoxGeometry(.084,.098,.004), [0,.05,s*.019]);
      part(body, teal, new BoxGeometry(.004,.098,.036), [s*.04,.05,0]);
      part(body, gold, tube(.0011,[s*.038,.001,.021],[s*.038,.05,.021],[s*.038,.099,.021]));
    }
    part(body, teal, new BoxGeometry(.08,.005,.038), [0,.002,0]);
    const flap = node(root,'catnip_flap',[0,.099,-.02]);
    part(flap, coral, new BoxGeometry(.085,.004,.046), [0,0,.021]);
    part(flap, coral, new BoxGeometry(.085,.024,.003), [0,-.011,.043]);
    part(flap, gold, oval(.005,.005,.002),[0,-.014,.045]);
    swing(clip,flap,[1,0,0],0,-1.4,-1.53,-.25,0);
    part(body, linen, oval(.027,.027,.002), [0,.041,.021]);
    for (const s of [-1,1]) part(body, leaf, oval(.009,.015,.002).rotateZ(.65*s), [-s*.009,.044,.024]);
    part(body, teal, tube(.0011,[0,.025,.026],[0,.036,.026],[.014,.054,.026]));
    for (let i=0;i<15;i++) {
      const inside = i<8;
      part(body,leaf,oval(.0035,.0018,.009).rotateY(i*2.4),[Math.sin(i*4)*.024,inside?.094:.002,inside?Math.cos(i)*.008:.046+Math.cos(i)*.012]);
    }
    const toy = node(root,'catnip_toy',[.079,.019,.024]);
    part(toy,coral,oval(.022,.017,.042));
    part(toy,coral,new CylinderGeometry(.002,.022,.034,3).rotateX(Math.PI/2),[0,0,-.045]);
    for (const s of [-1,1]) part(toy,black,oval(.003,.003,.003),[s*.015,.006,.026]);
    swing(clip,toy,[0,1,0],0,.2,.27,-.16,0);
  }
  {
    const { root, body, clip } = family('laser', zero, 'point');
    part(body,mint,rod(.012,.112)); part(body,black,rod(.013,.038),[0,0,-.03]);
    for (const z of [-.054,-.048,-.013,.043,.052]) part(body,gold,ring(.0124,.0014),[0,0,z]);
    part(body,coral,oval(.006,.003,.009),[0,.012,.012]);
    const lens = node(root,'laser_emitter',[0,0,.058]);
    part(lens,black,rod(.009,.005));part(lens,light,rod(.004,.003),[0,0,.003]);
    const dot = node(root,'laser_dot',[0,-.013,.27]);
    part(dot,light,oval(.004,.001,.004));
    const mouse = node(root,'laser_mouse',[.027,.004,.228]);
    part(mouse,linen,oval(.021,.018,.035));
    for(const s of [-1,1]) {
      part(mouse,coral,oval(.009,.01,.003),[s*.013,.015,.012]);
      part(mouse,black,oval(.002,.002,.002),[s*.009,.005,.03]);
    }
    part(mouse,coral,oval(.004,.003,.003),[0,0,.035]);
    part(mouse,teal,tube(.0018,[0,0,-.028],[.01,-.012,-.05],[.033,-.015,-.052],[.046,-.014,-.075]));
    swing(clip,mouse,[0,1,0],0,-.39,-.56,-.27,0);
  }
  {
    const { root, body, clip } = family('feather', zero, 'wand');
    part(body,mint,rod(.0055,.42), [0,0,.16]);
    part(body,teal,rod(.012,.112));
    for(const z of [-.055,.053,.368]) part(body,gold,rod(z>.1?.008:.013,.009), [0,0,z]);
    const cord = node(root,'feather_cord',[0,0,.37]);
    part(cord,coral,tube(.0017,[0,0,0],[0,-.042,.081],[0,-.121,.123],[0,-.205,.127]));
    const tuft = node(cord,'feather_tuft',[0,-.205,.127]);
    part(tuft,gold,ring(.008,.002));
    part(tuft,gold,oval(.011,.012,.011),[0,-.018,0]);
    part(tuft,black,ring(.01,.001).rotateX(Math.PI/2),[0,-.022,0]);
    for(const s of [-1,0,1]) {
      const barb = node(tuft,'feather_vane_' + (s+1),[0,-.026,0]);
      const shade = s<0?coral:s>0?mint:linen;
      part(barb,shade,oval(.014,.052,.003),[0,-.051,0]);
      part(barb,linen,tube(.00085,[0,0,.003],[0,-.054,.003],[0,-.101,.002]));
      for(let i=0;i<7;i++) for(const direction of [-1,1]) {
        const z=-.014-i*.01;
        part(barb,shade,new SphereGeometry(1,8,5).scale(.002,.012,.0016).rotateZ(direction*.63),[direction*.009,z-.012,.001]);
      }
      swing(clip,barb,[0,0,1],s*.46,s*.53+.13,s*.38,s*.5-.14,s*.46);
    }
    swing(clip,cord,[1,0,0],0,.21,0,-.22,0);
    swing(clip,tuft,[0,0,1],0,.38,0,-.38,0);
  }
  const {root, body, clip} = family('harness', [.18,.29,-.19], 'leash_grip');
  const fits = Object.fromEntries(Object.entries(builds.builds).map(([id, build]) => {
    const spine = (build.groups as { spine?: { girth?: number; length?: number } }).spine;
    // Scale about the resident spine, then compensate the stance of short legs.
    const girth = spine?.girth ?? 1, length = spine?.length ?? 1;
    return [id, { scale: [girth,girth,length], offset: [0,.26*(1-girth) - (id==='kitten'?.024:0),.15*(length-1)], rootScale: build.scale }];
  }));
  root.setExtras({...root.getExtras(), fits});
  const back = node(root,'harness_spine',[0,.27,0]), chest = node(back,'harness_chest',[0,-.019,.093]);
  const skin = doc.createSkin('Adjustable walking vest').setSkeleton(back).addJoint(back).addJoint(chest)
    .setInverseBindMatrices(doc.createAccessor().setType('MAT4').setBuffer(buffer).setArray(inverseBindMatrices([back.getWorldTranslation(),chest.getWorldTranslation()])));
  const straps = node(root,'harness_straps').setSkin(skin);
  // Flattened tubular webbing. The angled front band clears the forelegs
  // under the chin, and the belly band closes behind both elbows.
  for (const front of [false,true]) {
    const band = ring(.05,.006);
    const pos = band.getAttribute('position');
    for (let i=0;i<pos.count;i++) {
      const a = Math.atan2(pos.getY(i),pos.getX(i));
      const delta = Math.hypot(pos.getX(i),pos.getY(i)) - .05;
      pos.setXYZ(i,Math.cos(a)*((front?.061:.055)+delta*.36),
        (front?.235:.223)+Math.sin(a)*((front?.08:.075)+delta*.36),
        (front?.128-.05*Math.sin(a):0)+1.32*pos.getZ(i));
    }
    band.computeVertexNormals();part(straps,teal,band);
    for(const s of [-1,1]) {
      const p:V = [s*(front?.061:.055),front?.235:.223,front?.128:0];
      part(straps,gold,new BoxGeometry(.007,.023,.024),p);
      part(straps,black,new BoxGeometry(.008,.014,.017),p);
      part(straps,coral,new BoxGeometry(.009,.005,.017),p);
    }
  }
  // Segments on the dorsal and sternal bridges allow the two bones to bend.
  part(straps,coral,new BoxGeometry(.024,.005,.084,1,1,14).rotateX(-.19), [0,.306,.039]);
  part(straps,teal,new BoxGeometry(.019,.005,.18,1,1,24).rotateX(-.027), [0,.151,.089]);
  const attachment = node(back,'harness_ring',[0,.041,.018]);
  part(attachment,gold,ring(.012,.0024).rotateY(Math.PI/2));
  part(body,gold,ring(.009,.002),[.009,.325,.018]);
  part(body,coral,tube(.0034,[.014,.325,.018],[.084,.264,.01],[.141,.187,-.074],[.18,.241,-.19]));
  const handle = node(body,'harness_handle',[.18,.29,-.19]);
  part(handle,teal,ring(.041,.006).scale(.58,1.18,1));
  part(handle,gold,new BoxGeometry(.021,.013,.012),[0,-.048,0]);
  swing(clip,chest,[0,1,0],0,.12,0,-.12,0);
  swing(clip,handle,[0,1,0],0,.4,0,-.4,0);

  // Merge by material within each articulated part. All five families share
  // their small original PBR maps. The viewer only draws the selected family.
  const textures = new Set<ReturnType<Document['createTexture']>>();
  for(const [parent, batches] of pieces) {
    const mesh = doc.createMesh(parent.getName());
    for(const [mat, shapes] of batches) {
      for(const map of [mat.getBaseColorTexture(),mat.getNormalTexture(),mat.getMetallicRoughnessTexture()]) textures.add(map!);
      const geo = mergeGeometries(shapes);
      if (parent === straps) {
        const pos=geo.getAttribute('position'), indices:number[]=[], weights:number[]=[];
        for(let i=0;i<pos.count;i++) {
          const t = Math.min(1, Math.max(0,(pos.getZ(i)-.016)/.061));
          indices.push(0,1,0,0); weights.push(1-t,t,0,0);
        }
        geo.setAttribute('skinIndex',new Uint16BufferAttribute(indices,4));
        geo.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
      }
      mesh.addPrimitive(primitive(doc,geo).setMaterial(mat));
      geo.dispose(); for(const shape of shapes) shape.dispose();
    }
    parent.setMesh(mesh);
  }
  for(const tex of textures) {
    let image: Uint8Array = tex.getImage()!;
    while (tex.getSize()![0] > 256) {
      image = await half(image,tex.getMimeType());
      tex.setImage(image);
    }
  }
  const path = 'public/assets/art/perks.glb';
  const stats = await saveAsset(doc,path,100000);
  await checkPerks(path);
  return stats;
}
