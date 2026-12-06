/** Separate anatomical eye globes/cornea, dental surfaces, tongue, sheathed claws and tapered vibrissae. */
import { SphereGeometry } from 'three';
import { type Anatomy, type EyeFrame } from './anatomy.ts';
import { type Rig, joint } from './skeleton.ts';
import { type Vec3, add, scale, sub, normalize, cross } from './sdf.ts';
export interface Detail {name:string;material:string;positions:Float64Array;indices:Uint32Array;uv:Float32Array;bone:string;lowerMouth?:boolean;}
interface PadSurface {positions:Float64Array;indices:Uint32Array;}
/** Ray/triangle intersection on the final sculpt: each vibrissa seats in its pad. */
function padRoot(surface:PadSurface|undefined,fallback:Vec3,side:number,y:number,z:number):Vec3 {
 if(!surface)return [fallback[0],y,z];
 const P=surface.positions,I=surface.indices;let outer=-Infinity;
 for(let t=0;t<I.length;t+=3){
  const a=I[t]!*3,b=I[t+1]!*3,c=I[t+2]!*3;
  const ay=P[a+1]!,az=P[a+2]!,by=P[b+1]!,bz=P[b+2]!,cy=P[c+1]!,cz=P[c+2]!;
  const det=(by-ay)*(cz-az)-(cy-ay)*(bz-az);if(Math.abs(det)<1e-14)continue;
  const u=((y-ay)*(cz-az)-(cy-ay)*(z-az))/det,v=((by-ay)*(z-az)-(y-ay)*(bz-az))/det;
  if(u<0||v<0||u+v>1)continue;
  const x=side*(P[a]!+u*(P[b]!-P[a]!)+v*(P[c]!-P[a]!));
  if(x>0&&x<.030)outer=Math.max(outer,x);
 }
 if(!Number.isFinite(outer))throw new Error('Whisker root missed registered pad');
 return [side*(outer-.00008),y,z];
}
function eyeMesh(e:EyeFrame,lod:number,cornea:boolean):Detail {
 const ring=[32,20,12][lod]!, rows=cornea?[7,5,3][lod]!: [20,12,8][lod]!,P:number[]=[],UV:number[]=[],I:number[]=[];
 for(let j=0;j<=rows;j++) {const theta=(cornea?1.0:Math.PI)*j/rows,uvr=theta<=1.0?theta*.42:.42+(theta-1.0)/(Math.PI-1.0)*.08;
  for(let i=0;i<=ring;i++){const a=i/ring*Math.PI*2, d=add(scale(e.axis,Math.cos(theta)),add(scale(e.lateral,Math.sin(theta)*Math.cos(a)),scale(e.up,Math.sin(theta)*Math.sin(a))));const r=e.radius+(cornea?.00028+.00065*Math.cos(theta*Math.PI/2)**2:0);P.push(...add(e.center,scale(d,r)));UV.push(.5+Math.cos(a)*uvr,.5+Math.sin(a)*uvr);}}
 for(let j=0;j<rows;j++)for(let i=0;i<ring;i++){const a=j*(ring+1)+i,b=a+1,c=a+ring+1,d=c+1;if(j>0)I.push(a,b,c);if(cornea||j<rows-1)I.push(b,d,c);}
 // L's polar frame is right-handed looking toward the optical axis; R reverses it.
 if(e.side>0)for(let i=0;i<I.length;i+=3)[I[i+1],I[i+2]]=[I[i+2]!,I[i+1]!];
 const side=e.side>0?'L':'R';return {name:`cat_${cornea?'cornea':'eye'}_${side}`,material:cornea?'cat_cornea':'cat_eye',positions:Float64Array.from(P),indices:Uint32Array.from(I),uv:Float32Array.from(UV),bone:`eye_${side}`};
}
function ellipsoid(name:string,material:string,c:Vec3,r:Vec3,bone:string,lod:number,lowerMouth=false):Detail{const g=new SphereGeometry(1,[16,12,8][lod]!,[10,8,5][lod]!);const a=g.getAttribute('position'),P=new Float64Array(a.count*3);for(let i=0;i<a.count;i++)P.set([c[0]+a.getX(i)*r[0],c[1]+a.getY(i)*r[1],c[2]+a.getZ(i)*r[2]],i*3);return {name,material,positions:P,indices:Uint32Array.from(g.index!.array),uv:Float32Array.from(g.getAttribute('uv').array),bone,lowerMouth};}
function tube(name:string,material:string,pts:Vec3[],radius:number,sides:number,bone:string,lowerMouth=false):Detail{const P:number[]=[],UV:number[]=[],I:number[]=[];pts.forEach((p,j)=>{const dir=normalize(sub(pts[Math.min(j+1,pts.length-1)]!,pts[Math.max(0,j-1)]!)),r=radius*(1-j/(pts.length-1)*.97),a=normalize(cross(dir,Math.abs(dir[1])<.9?[0,1,0]:[1,0,0])),b=cross(dir,a);for(let i=0;i<sides;i++){const th=i/sides*Math.PI*2;P.push(...add(p,add(scale(a,r*Math.cos(th)),scale(b,r*Math.sin(th)))));UV.push(i/sides,j/(pts.length-1));}});for(let j=0;j<pts.length-1;j++)for(let i=0;i<sides;i++){const a=j*sides+i,b=j*sides+(i+1)%sides,c=a+sides,d=b+sides;I.push(a,b,c,b,d,c);}return {name,material,positions:Float64Array.from(P),indices:Uint32Array.from(I),uv:Float32Array.from(UV),bone,lowerMouth};}
export function details(cat:Anatomy,rig:Rig,lod:number,surface?:PadSurface):Detail[]{const out:Detail[]=[];for(const e of cat.eyes){out.push(eyeMesh(e,lod,false));out.push(eyeMesh(e,lod,true));}
 const H=joint(rig,'head'),mouthY=H[1]-.016;
 out.push(ellipsoid('cat_tongue','cat_mouth',[0,mouthY-.004,H[2]+.045],[.007,.002,.014],'jaw',lod,true));
 for(const lower of [false,true]){const dy=lower?-.009:.008,bone=lower?'jaw':'head',depth=lower?-.012:0;const gum:Vec3[]=[];for(let i=0;i<=10;i++){const t=i/10*Math.PI;gum.push([Math.cos(t)*.008,mouthY+dy,H[2]+.049+depth+Math.sin(t)*.010]);}out.push(tube(`cat_${lower?'lower':'upper'}_gum`,'cat_mouth',gum,.0011,lod===0?6:4,bone,lower));for(const side of [-1,1]){const c:Vec3=[side*.0078,mouthY+dy,H[2]+.053+depth],sign=lower?1:-1;out.push(tube(`cat_${lower?'lower':'upper'}_canine_${side}`,'cat_teeth',[c,add(c,[side*.0004,sign*.002,-.0001]),add(c,[0,sign*.0045,.001])],.00145,[8,6,4][lod]!,bone,lower));}
 if(lod<2)for(let i=0;i<6;i++){const c:Vec3=[(i-2.5)*.0017,mouthY+dy,H[2]+.058+depth],sign=lower?1:-1;out.push(tube(`cat_${lower?'lower':'upper'}_incisor_${i}`,'cat_teeth',[c,add(c,[0,sign*.0018,0])],.00065,lod?4:6,bone,lower));}}
 for(const paw of cat.paws){const bone=`${paw.front?'front':'hind'}_${paw.side>0?'L':'R'}_paw`;for(const [i,t] of [...paw.toes,...(paw.dewclaw?[paw.dewclaw]:[])].entries()){out.push(tube(`cat_claw_${bone}_${i}`,'cat_claw',[add(t.tip,scale(t.dir,-.002)),add(t.tip,[0,.0004,0]),add(t.tip,add(scale(t.dir,.0018),[0,-.0007,0]))],.00075,lod===2?3:5,bone));}}
 for(const side of [-1,1]){const bone=`whisker_${side>0?'L':'R'}`,start=joint(rig,bone),rows=lod===2?3:6;
  for(let i=0;i<rows;i++){
   const row=lod===2?i:Math.floor(i/2),column=i%2;
   const y=start[1]+(row-1)*.0027+column*.0013,z=start[2]-.0038+column*.0045+row*.0003;
   const p=padRoot(surface,start,side,y,z),pts:Vec3[]=[],segments=lod===2?3:5;
   const reach=.033+.004*row+.004*column,fan=(row-1)*.0068+column*.0028;
   for(let k=0;k<=segments;k++){
    const t=k/segments,bend=t*t;
    pts.push(add(p,[side*(reach*t+.004*Math.sin(t*Math.PI/2)),fan*t-.0035*bend,
     (.010-column*.003)*t-(.016+row*.003)*bend]));
   }
   out.push(tube(`cat_whisker_${side}_${i}`,'cat_whisker',pts,.00018,lod===0?4:3,bone));
  }
 }
 return out;
}
