import { Matrix4, Quaternion, Vector3 } from 'three';
import { io } from './gltf.ts';

/** Exercise the decoded skin and hand sockets, including quantized weights. */
export async function checkPerks(path: string) {
  const root = (await io.read(path)).getRoot();
  const need = (name: string) => {
    const node = root.listNodes().find(n => n.getName() === name);
    if (!node) throw new Error('Missing perk attachment ' + name);
    return node;
  };
  const hand = (await io.read('public/assets/art/hand.glb')).getRoot();
  for (const id of ['coffee','catnip','laser','feather','harness']) {
    const parent = need(id), grip = need(id + '_grip');
    if (grip.getParentNode() !== parent || !grip.getWorldTranslation().every(Number.isFinite)
        || !hand.listAnimations().some(a => a.getName() === parent.getExtras().handPose)
        || !root.listAnimations().find(a => a.getName() === 'perk.'+id)?.listChannels().length) {
      throw new Error('Invalid hand or demo binding for ' + id);
    }
  }
  for (const name of ['coffee_steam','catnip_flap','catnip_toy','laser_dot','laser_mouse','laser_emitter',
    'feather_tuft','feather_cord','harness_handle','harness_ring']) need(name);
  const node = need('harness_straps'), skin = node.getSkin()!, bind = skin.getInverseBindMatrices()!;
  const bones = skin.listJoints(), rest = bones.map(n => n.getRotation());
  // Meshopt folds the vertex dequantization transform into each bind matrix.
  const bindSpace = new Matrix4().fromArray(bones[0]!.getWorldMatrix()).multiply(new Matrix4().fromArray(bind.getElement(0,[])));
  const fits = need('harness').getExtras().fits as Record<string,{scale: number[]; offset:number[]; rootScale:number}>;
  for (const id of ['adult','kitten','chunky','senior','compact','lithe']) {
    const fit = fits[id]!;
    const scale = new Vector3().fromArray(fit.scale).multiplyScalar(fit.rootScale);
    const offset = new Vector3().fromArray(fit.offset).multiplyScalar(fit.rootScale);
    for (const angle of [-.12,0,.12]) {
      need('harness_chest').setRotation(new Quaternion().setFromAxisAngle(new Vector3(0,1,0),angle).toArray());
      const matrices = bones.map((bone,i) => new Matrix4().fromArray(bone.getWorldMatrix()).multiply(new Matrix4().fromArray(bind.getElement(i,[]))));
      let moved=0, planted=0, blended=0;
      for (const prim of node.getMesh()!.listPrimitives()) {
        const pos=prim.getAttribute('POSITION')!, joints=prim.getAttribute('JOINTS_0')!, weights=prim.getAttribute('WEIGHTS_0')!;
        for(let i=0;i<pos.getCount();i++) {
          const vertex=new Vector3().fromArray(pos.getElement(i,[])), indices=joints.getElement(i,[]), w=weights.getElement(i,[]);
          if (Math.abs(w.reduce((a,b)=>a+b,0)-1)>.001) throw new Error('Harness weight sum');
          const bound=new Vector3().copy(vertex).applyMatrix4(bindSpace);
          const point=new Vector3();
          for(let k=0;k<4;k++) if(w[k]) point.addScaledVector(vertex.clone().applyMatrix4(matrices[indices[k]!]!),w[k]!);
          if(w.some(value => value>.01 && value<.99)) blended++;
          const delta=point.distanceTo(bound);
          if(!(delta < (angle?.021:.0001))) throw new Error(`Harness deformation ${id}: ${delta}`);
          if(delta>.001) moved++; else planted++;
          point.multiply(scale).add(offset);
          if(!(point.y>.06 && point.y<.36 && Math.abs(point.x)<.11)) throw new Error('Invalid harness fit ' + id);
        }
      }
      if(!blended || !planted || (angle && !moved)) throw new Error('Rigid harness straps');
    }
  }
  bones.forEach((n,i)=>n.setRotation(rest[i]!));
}
