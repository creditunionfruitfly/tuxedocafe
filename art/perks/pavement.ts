import {
  Color, DataTexture, DoubleSide, Float32BufferAttribute, BufferGeometry, InstancedMesh,
  LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Vector3, type Object3D,
} from 'three';
import street from '../../data/downtown.json' with { type:'json' };

/** Two outdoor draws. Soft paw contacts follow the actual pose. The folded
 * leaf shape doubles as a wing, with both halves pivoting at the midrib. */
export function pavement(cat:Object3D) {
  const paws=['front_L','front_R','hind_L','hind_R'].map(name=>cat.getObjectByName(name+'_paw')!);
  const spine=cat.getObjectByName('spine_03')!;
  const eyes:{node:Mesh<BufferGeometry,MeshStandardMaterial>; original:Color; intensity:number}[]=[];
  cat.traverse(node=>{
    if(node instanceof Mesh && node.material.name==='cat_eye') {
      eyes.push({node,original:node.material.emissive.clone(),intensity:node.material.emissiveIntensity});
    }
  });
  const pixels=new Uint8Array(32*32*4).fill(255);
  for(let i=0;i<1024;i++) {
    const d=((i%32-15.5)**2+(Math.floor(i/32)-15.5)**2)/240;
    pixels[i*4+3]=Math.round(255*Math.max(0,1-d)**2);
  }
  const mask=new DataTexture(pixels,32,32);
  mask.magFilter=mask.minFilter=LinearFilter; mask.needsUpdate=true;
  const shadow=new InstancedMesh(new PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new MeshBasicMaterial({map:mask,color:0x2c1f26,opacity:.48,transparent:true,depthWrite:false}),5);
  const blade=new BufferGeometry();
  blade.setAttribute('position',new Float32BufferAttribute([
    0,0,0,-.28,.1,.28,-.26,.12,.65,0,.27,1,.28,.06,.64,.28,.08,.28,0,0,.47,
  ],3)).setIndex([0,1,6,1,2,6,2,3,6,3,4,6,4,5,6,5,0,6]);
  blade.computeVertexNormals();
  const leaves=new InstancedMesh(blade,new MeshStandardMaterial({side:DoubleSide,roughness:.82,forceSinglePass:true}),
    64+street.planters.length*24+street.lamps.length*6);
  shadow.frustumCulled=leaves.frustumCulled=false;
  const transform=new Matrix4(), scale=new Vector3(), pos=new Vector3(), tint=new Color();
  let fixed=0;
  // Scattered windrows, then sprays curling over the stone lips.
  for(let i=0;i<64;i++) {
    const x=19*Math.sin(i*13.63), z=-6.24+Math.cos(1.471*i);
    transform.makeRotationY(i*2.4).scale(scale.setScalar(.036+.023*Math.cos(i))).setPosition(x,-.003,z);
    leaves.setMatrixAt(fixed,transform); leaves.setColorAt(fixed++,tint.set(i%3?0xc99b52:0x709342));
  }
  const planterColors=[0x659b4f,0xa1c569,0x3f764a,0x609341];
  for(let i=0;i<street.planters.length*24;i++) leaves.setColorAt(fixed+i,tint.set(planterColors[i%4]!));
  for(let i=fixed+street.planters.length*24;i<leaves.instanceMatrix.count;i++) leaves.setColorAt(i,tint.setRGB(3.4,2.9,1.55));
  let active=false;
  function restore(){
    for(const eye of eyes) {
      eye.node.material.emissive.copy(eye.original);
      eye.node.material.emissiveIntensity=eye.intensity;
    }
    shadow.removeFromParent(); leaves.removeFromParent(); active=false;
  }
  return {
    update(parent:Object3D,outdoor:boolean,elapsed:number,reduced:boolean,daylight:number) {
      if(!outdoor) { if(active) restore(); return; }
      if(parent!==shadow.parent) parent.add(shadow,leaves);
      active=true;
      const t=reduced?0:elapsed;
      for(const eye of eyes) {
        eye.node.material.emissive.setRGB(.57,.67,.24);
        eye.node.material.emissiveIntensity=.068*(1-daylight);
      }
      spine.getWorldPosition(pos);
      transform.makeRotationY(cat.rotation.y).scale(scale.set(.32,1,.61)).setPosition(pos.x,-.0004,pos.z);
      shadow.setMatrixAt(0,transform);
      for(let i=0;i<paws.length;i++) {
        paws[i]!.getWorldPosition(pos);
        const contact=Math.max(0,1-Math.max(0,pos.y-.027)*11);
        transform.makeRotationY(cat.rotation.y).scale(scale.set(.1*contact,1,.14*contact)).setPosition(pos.x,-.0003,pos.z);
        shadow.setMatrixAt(i+1,transform);
      }
      shadow.instanceMatrix.needsUpdate=true;
      let n=fixed;
      for(let k=0;k<street.planters.length;k++) {
        const planter=street.planters[k]!, x=planter[0]!, z=planter[1]!;
        for(let j=0;j<24;j++) {
          const a=j*2.4+k, dx=Math.sin(a), dz=Math.cos(a);
          const wind=Math.sin(t*1.95+j*.14+k);
          transform.makeRotationY(a+wind*.12).multiply(tilt.makeRotationX(.61+.43*Math.cos(a*3)+wind*.18));
          transform.scale(scale.setScalar(.18+.06*Math.sin(j*2))).setPosition(x+.47*dx,.694,z+.35*dz);
          leaves.setMatrixAt(n++,transform);
        }
      }
      if(daylight<.48) for(const x of street.lamps) for(let i=0;i<3;i++) {
        const a=i*2.39+t*1.42+x, y=1.9+.54*Math.sin(a*.78)+.13*Math.sin(t*3+i);
        for(let side=-1;side<=1;side+=2) {
          transform.makeRotationY(a+side*1.27).multiply(tilt.makeRotationX(-.69-.62*Math.cos(t*15+i)));
          transform.scale(scale.setScalar(.026)).setPosition(x+.44*Math.sin(a),y,-7.16+.39*Math.cos(a));
          leaves.setMatrixAt(n++,transform);
        }
      }
      leaves.count=n; leaves.instanceMatrix.needsUpdate=true;
    },
    dispose(){
      if(active) restore();
      for(const mesh of [shadow,leaves]) { mesh.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); }
      mask.dispose();
    },
  };
}
const tilt=new Matrix4();
