import { Document } from '@gltf-transform/core';
import { BoxGeometry, CylinderGeometry, DodecahedronGeometry, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createCafeMaterials, applySurfaceUV } from '../../../tools/art/materials.ts';
import { primitive, saveAsset } from '../../../tools/art/gltf.ts';
import layout from '../../../data/downtown.json' with { type: 'json' };

type P = [number, number, number];
// Five-row marquee lettering. Horizontal runs share one raised enamel bar.
const alphabet: Record<string,number[]> = {
  A:[2,5,7,5,5], B:[6,5,6,5,6], C:[3,4,4,4,3], D:[6,5,5,5,6], E:[7,4,6,4,7], F:[7,4,6,4,4],
  G:[3,4,5,5,3], H:[5,5,7,5,5], I:[7,2,2,2,7], J:[7,1,1,5,2], K:[5,5,6,5,5], L:[4,4,4,4,7],
  M:[17,27,21,17,17], N:[9,13,11,9,9], O:[2,5,5,5,2], P:[6,5,6,4,4], Q:[6,9,9,10,5],
  R:[6,5,6,5,5], S:[3,4,2,1,6], T:[7,2,2,2,2], U:[5,5,5,5,7], V:[5,5,5,5,2],
  W:[17,17,21,27,17], X:[5,5,2,5,5], Y:[5,5,2,2,2], Z:[7,1,2,4,7], ' ':[0,0,0,0,0],
};
export async function makeSidewalk() {
  const doc = new Document(), scene = doc.createScene('Linden Row');
  doc.createBuffer();
  const palette = await createCafeMaterials(doc);
  const groups = new Map<string,Map<string,BufferGeometry[]>>();
  let group = 'block';
  function add(geo: BufferGeometry, mat: string, p: P, rotation: P = [0,0,0]) {
    if (geo.index) geo = geo.toNonIndexed();
    applySurfaceUV(geo,mat);
    geo.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2]).translate(...p);
    const parts = groups.get(group) ?? new Map<string,BufferGeometry[]>();
    if (!parts.has(mat)) parts.set(mat,[]);
    parts.get(mat)!.push(geo); groups.set(group,parts);
  }
  const box = (mat:string,x:number,y:number,z:number,w:number,h:number,d:number,rx=0) =>
    add(new BoxGeometry(w,h,d),mat,[x,y,z],[rx,0,0]);
  const orb = (mat:string,x:number,y:number,z:number,r:number,h=r,d=r) =>
    add(new DodecahedronGeometry(1).scale(r,h,d),mat,[x,y,z]);
  const post = (mat:string,x:number,y:number,z:number,r:number,h:number) =>
    add(new CylinderGeometry(r*.85,r,h,10),mat,[x,y,z]);
  const rod = (mat:string,a:P,b:P,r:number) => {
    const delta = new Vector3(...b).sub(new Vector3(...a));
    const shape = new CylinderGeometry(r,r,delta.length(),7).rotateX(Math.PI/2);
    shape.lookAt(delta); add(shape,mat,delta.multiplyScalar(.5).add(new Vector3(...a)).toArray());
  };
  function sign(text:string,x:number,y:number,z:number,face:number,unit=.058) {
    const width = (letter:string) => Math.max(...alphabet[letter]!).toString(2).length + 1;
    let start = -(Array.from(text).reduce((sum,c)=>sum+width(c),0)-1)/2;
    for (const letter of text) {
      const w = width(letter);
      alphabet[letter]!.forEach((bits,row) => {
        for (let i=0;i<w-1;i++) if (bits & (1 << (w-i-2))) {
          box('light',x+face*(start+i+.5)*unit,y+(2-row)*unit,z,unit*1.01,unit*1.01,.035);
        }
      });
      start+=w;
    }
  }
  box('sky',0,10,0,120,120,120);
  box('charcoal',0,-.24,-11.8,86,.20,9);
  for(let x=-38;x<40;x+=3) box('cream',x,-.137,-12.2,1.5,.004,.09);
  for (const side of [-1,1]) {
    const z = side===1 ? -7.55 : -16;
    box('stone',0,-.1,z+side*3.85,85,.18,7.7);
    for(let i=-44;i<44;i++) {
      box('cream',i+.5,-.04,z,.99,.105,.21);
      box('oakPale',i,-.008,z+side*3.85,.012,.004,7.6);
    }
    for(let j=1;j<10;j++) box('oakPale',0,-.008,z+side*j*.79,85,.004,.015);
  }
  const names = ['FOLIO','SUNDAE','BUD CLUB','SALT','LINDEN','PLUM POST','REED','MOSS','BEAN'];
  const colors = ['terracotta','teal','oakDark','paintLagoon','charcoal'];
  function shop(x:number,z:number,f:number,index:number,w:number,name:string) {
    const trim = colors[index%colors.length]!, wall = ['oakPale','plaster','terracotta','cream'][index%4]!;
    const h = 7.6 + index%4*1.92;
    box(wall,x,h/2,z-3*f,w-.04,h,6);
    box(trim,x,1.65,z+.05*f,w-.05,3.3,.18);
    box('cream',x,3.43,z+.14*f,w,.14,.45);
    box(trim,x,h,z+.10*f,w,.19,.35);
    for(let n=-1;n<=1;n++) {
      const cx=x+n*w*.302;
      box('glass',cx,1.45,z+.17*f,w*.27,2.27,.08);
      box('brass',cx,1.92,z+.22*f,w*.27,.045,.05);
      box('oakDark',cx,1.14,z+.22*f,.05,1.55,.07);
      box('cream',cx,.285,z+.20*f,w*.285,.1,.18);
      for(let level=4.75;level<h-.48;level+=2.2) {
        box('oakDark',cx,level,z+.06*f,1.1,1.59,.15);
        box((n+index+Math.floor(level))%3?'glass':'light',cx,level,z+.15*f,.94,1.4,.06);
        box('cream',cx,level-.82,z+.11*f,1.28,.13,.29);
        box(trim,cx,level,z+.20*f,.04,1.42,.04);
        box(trim,cx,level+.26,z+.20*f,1,.05,.04);
      }
    }
    for(let j=0;j<14;j++){
      const c=j%2?trim:'cream',px=x+((j+.5)/14-.5)*(w-.25);
      box(c,px,2.51,z+.57*f,(w-.25)/14,.09,.79,f*.35);
      box(c,px,2.31,z+.92*f,(w-.25)/14,.18,.06);
    }
    box('charcoal',x,3.03,z+.21*f,w-.48,.54,.12);
    sign(name,x,3.03,z+.29*f,f,name.length>9?.075:.082);
    if(name==='TUXEDO CAFE') {
      box('oak',x,1.11,z+.26*f,1.2,2.22,.14);
      box('glass',x,1.52,z+.34*f,.94,1.08,.03);
      box('brass',x+.42,.98,z+.4*f,.04,.31,.08);
      sign('OPEN',x,1.52,z+.37*f,f,.041);
    }
  }
  for(let i=-5;i<=5;i++) {
    shop(i*5,-19,1,i+8,5,names[(i+6)%9]!);
    if(i)shop(Math.sign(i)*(Math.abs(i)*5+1.5),-4,-1,i+6,5,names[(i+13)%9]!);
    const h=12+Math.abs((i*41)%14);
    box(i%2?'paintTeal':'stone',i*6,h/2,-29,5.7,h,5);
    box('charcoal',i*6+1,h+.8,-29,2,1.6,2);
  }
  shop(0,.32,-1,3,8,'TUXEDO CAFE');
  for(const side of [-1,1]){
    box('terracotta',side*4.10,4,-1.85,.3,8,4.4);
    for(let i=0;i<5;i++)box('oakDark',side*3.93,1.36,-i*.84, .08,2.72,.075);
    const x=layout.benches[side===1?1:0]![0]!;
    box('oak',x,.41,-2.55,.54,.09,1.76);
    for(let j=0;j<3;j++)box('oakLight',x+side*.255,.57+j*.136,-2.55,.067,.103,1.76);
    for(const dz of [-.66,.66]) box('charcoal',x,.2,-2.55+dz,.43,.4,.08);
  }
  for(const [index,[xx,zz]] of layout.planters.entries()) {
    const x=xx!,z=zz!;
    box('terracotta',x,.28,z,1.12,.58,.84);box('cream',x,.55,z,1.17,.1,.91);
    box('coffee',x,.603,z,1.07,.02,.8);
    // Narrow, irregular conifers at the courtyard entrance and along the curb.
    if (index >= 2) {
      const height = index < 4 ? 3.58 : 4.47;
      add(new CylinderGeometry(.014,.105,height,10),'oakDark',[x,.61+height/2,z]);
      for(let tier=0;tier<9;tier++) for(let branch=0;branch<8;branch++){
        const angle=branch*Math.PI*.25+tier*1.27+index, dx=Math.cos(angle),dz=Math.sin(angle);
        const span=(.87-tier*.075)*(.93+.13*Math.sin(angle*4.1+tier));
        const y=1.21+tier*(height-.62)/9+.072*Math.cos(angle*3+index);
        const sag=.14+.067*Math.sin(angle*5.7);
        rod('oakDark',[x,y,z],[x+dx*span,y-sag,z+dz*span],.015);
        group='foliage';
        for(let j=0;j<6;j++) for(const side of [-1,1]){
          const t=j*.14+.2, lateral=(.21-t*.14)*side;
          const start=new Vector3(x+dx*span*t,y-sag*t,z+dz*span*t);
          const axis=new Vector3(dx*.16-dz*lateral,.11+.06*Math.sin(angle*3+j),dz*.16+dx*lateral);
          const frond=new CylinderGeometry(0,.077-tier*.004,axis.length(),4).rotateX(Math.PI/2);
          frond.lookAt(axis);
          add(frond,(j+branch+tier)%5?'leaf':'leafLight',start.addScaledVector(axis,.5).toArray());
        }
        group='block';
      }
      add(new CylinderGeometry(.005,.125,.52,8),'leaf',[x,.53+height,z]);
    } else post('oakDark',x,1.58,z,.11,2.4);
    for(let j=0;j<9;j++) {
      const a=j*2.4,dx=Math.cos(a),dz=Math.sin(a);
      if(index<2) rod('oakDark',[x,1.64+j*.09,z],[x+dx*.7,2.85+j*.085,z+dz*.7],.04);
      group='foliage';
      if(index<2) orb(j%2?'leaf':'leafLight',x+dx*.69,2.93+j*.16,z+dz*.69,.84,.76,.9);
      orb('leaf',x+dx*.4,.68,z+dz*.29,.23,.16,.18);
      orb(j%3?'pastry':'cream',x+dx*.4,.82,z+dz*.29,.076);
      group='block';
    }
  }
  for(const x of layout.lamps) {
    post('charcoal',x,1.73,-7.16,.049,3.46);post('charcoal',x,.31,-7.16,.11,.64);
    post('brass',x,3.35,-7.16,.2,.09);
    add(new SphereGeometry(.225,12,8),'light',[x,3.58,-7.16]);
  }
  for(const z of [-1.28,-3.55]) for(let i=0;i<14;i++) {
    const y=(k:number)=>3.06+.013*(k-7)**2;
    const x=(i-7)*.51;
    rod('charcoal',[x,y(i),z],[x+.51,y(i+1),z],.012);
    post('brass',x,y(i)-.075,z,.03,.15);
    orb('light',x,y(i)-.19,z,.085,.11);
  }
  function car(x:number,z:number,paint:string,dir:number){
    add(new RoundedBoxGeometry(3.85,.72,1.63,2,.19),paint,[x,.45,z]);
    add(new RoundedBoxGeometry(2.22,.82,1.47,2,.28),'glass',[x-.14*dir,.92,z]);
    box(paint,x-.14*dir,1.32,z,1.65,.063,1.05);
    box(paint,x,.99,z,.091,.62,1.51);
    for(const side of [-1,1]){
      for(const along of [-1,1]) {
        add(new CylinderGeometry(.33,.33,.19,16),'charcoal',[x+along*1.19,.19,z+side*.78],[Math.PI/2,0,0]);
        add(new CylinderGeometry(.17,.17,.20,12),'metal',[x+along*1.19,.19,z+side*.79],[Math.PI/2,0,0]);
      }
      box('light',x+dir*1.91,.56,z+side*.48,.05,.16,.38);
      box('terracotta',x-dir*1.91,.53,z+side*.61,.05,.22,.25);
    }
  }
  for(const x of [-17,-9,6,15])car(x,-8.86,x%2?'teal':'cream',1);
  layout.cars.forEach(({speed},i)=>{group='traffic'+i;car(0,0,i?'terracotta':'paintTeal',Math.sign(speed));});
  for(const [name,parts] of groups) {
    const mesh=doc.createMesh(name);
    for(const [key,items] of parts){
      const joined=mergeGeometries(items);
      mesh.addPrimitive(primitive(doc,joined).setMaterial(palette[key]!));
    }
    scene.addChild(doc.createNode(name).setMesh(mesh));
  }
  const result=await saveAsset(doc,'public/assets/art/env_sidewalk.glb',200000);
  if(result.bytes>15_000_000)throw new Error('Sidewalk exceeds streaming budget');
}
