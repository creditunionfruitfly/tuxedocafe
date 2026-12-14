import { Document } from '@gltf-transform/core';
import { BoxGeometry, CylinderGeometry, IcosahedronGeometry, OctahedronGeometry, PlaneGeometry, SphereGeometry } from 'three';
import { saveAsset } from '../../../tools/art/gltf.ts';
import layout from '../../../data/downtown.json' with { type: 'json' };
import { architecture } from './architecture.ts';
import { streetStudio, type P } from './studio.ts';
import { vehicles } from './vehicles.ts';

export async function makeSidewalk() {
  const doc = new Document(), studio = await streetStudio(doc);
  const {add,box,orb,rod,group,lamp}=studio;
  const iron=0x384044,brass=0xe9bc7c;
  group('horizon');box('sky',0,10,0,120,120,120);group('block');
  // Subdivide the receiving surfaces so the baked pools survive on the Phone tier.
  add(new PlaneGeometry(86,9,108,12),'asphalt',[0,-.14,-11.8],0xffffff,[-Math.PI/2,0,0]);
  for(let x=-38;x<40;x+=3)box('stucco',x,-.131,-12.2,1.52,.004,.093,0xffdd8c);
  for(const x of [-16,-6,3,18]) {
    box('asphalt',x,-.138,-10.473,2.31,.002,1.386,0xd0d2cf,0,.127);
    add(new CylinderGeometry(.301,.301,.009,24),'trim',[x,-.129,-10.431],0x9f9e9a);
    for(let i=-3;i<=3;i++)box('trim',x+i*.057,-.116,-10.431,.019,.004,.351,0x272a2b);
  }
  for(const s of [-1,1]){
    const z=s===1?-7.55:-16;
    add(new BoxGeometry(85,.18,7.7,85,1,8),'concrete',[0,-.1,z+s*3.85]);
    for(let i=-42;i<42;i++) {
      box('curb',i+.5,-.071,z,.993,.131,.199);
      box('curb',i+.5,-.021,z-s*.097,.99,.034,.039,0xf7f6f4,Math.PI/4);
      box('stucco',i,-.004,z+s*3.85,.014,.006,7.6,0x918779);
      if(i%7===0){
        box('trim',i,-.132,z-s*.292,.646,.012,.318,iron);
        for(let j=-5;j<=5;j++)box('trim',i+j*.054,-.124,z-s*.292,.024,.006,.283,0x11191d);
      }
    }
    for(let j=1;j<8;j++)box('stucco',0,-.004,z+s*j,85,.006,.014,0x918779);
    box('stucco',0,-.131,z-s*2.231,70,.003,.07);
    for(let x=-24;x<=24;x+=5)box('stucco',x,-.131,z-s*1.13,.072,.003,2.2);
  }
  architecture(studio);
  for(const [x,z] of layout.benches) {
    const s=Math.sign(x!);
    for(let i=-2;i<=2;i++)box('timber',x!+i*.105,.407,z!,.093,.062,1.76,0xb68255);
    for(let i=0;i<4;i++)box('timber',x!+s*(.226+.02*i),.538+i*.106,z!,.048,.091,1.76,0xb68255,0,0,-s*.15);
    for(const dz of [-.682,.682]){
      box('alloy',x!, .361,z!+dz,.524,.053,.068,iron);
      for(const d of [-.192,.192])rod('alloy',[x!+d,0,z!+dz],[x!+d*.86,.587,z!+dz],.028,iron);
      box('timber',x!,.605,z!+dz,.492,.046,.068,0xb68255);
      rod('alloy',[x!+s*.19,.34,z!+dz],[x!+s*.311,.899,z!+dz],.026,iron);
    }
  }
  function tree(x:number,z:number,index:number,r:number,base:number) {
    const h=2.7+r*.72;
    rod('bark',[x,base,z],[x+.11,h,z],.128*r,0xffffff,.051,9);
    for(let j=0;j<12;j++){
      const a=j*2.4+index, dx=Math.cos(a),dz=Math.sin(a);
      const reach=r*(.93-.043*j), y=h-.662+j*.148;
      const fork:P=[x+.078+dx*reach*.54,y-.24,z+dz*reach*.54];
      rod('bark',[x+.071,y-.921,z],fork,.052*r,0xffffff,.029);
      for(const s of [-1,1]){
        const u=x+dx*reach-s*dz*.271,v=z+dz*reach+s*dx*.271,cy=y+.118*s;
        rod('bark',fork,[u,cy,v],.031,0xffffff,.009,4);
        group('foliage');
        const tint=[0xcad7a6,0x9ccaa4,0xeef2ac,0xbaca83][(j+index+s+1)%4]!;
        add(new IcosahedronGeometry(1).scale(r*.561,.449,r*.495),'leaves',[u,cy+.155,v],tint,[j,a,s]);
        for(let k=0;k<(index>=10?3:7);k++){
          const b=k*2.399+j+index*.883+s*.479;
          const px=u+Math.cos(b)*r*.521,py=cy+.152+.283*Math.sin(b*3.8),pz=v+Math.sin(b)*r*.442;
          add(new OctahedronGeometry(1).scale(r*(.315+.091*Math.cos(b*11)),.204+.087*Math.sin(k*3.34),r*.257),'leaves',[px,py,pz],tint,[Math.sin(2*b),b,.62*Math.cos(b*2.2)]);
          for(let l=0;l<3;l++){
            const t=b+2.1*l+Math.cos(index+k*j+l*3.174);
            add(new OctahedronGeometry(1).scale(.142+.048*Math.sin(3*t),.025,.079),'leaves',
              [px+Math.cos(t)*.226,py+.185*Math.sin(b*7+l),pz+Math.sin(t)*.218],tint,[t*.52,-t,.273]);
          }
        }
        group('block');
      }
    }
  }
  for(const [index,[xx,zz]] of layout.planters.entries()){
    const x=xx!,z=zz!;
    box('stucco',x,.287,z,1.123,.585,.826,0xb0694a);
    box('limestone',x,.551,z,1.17,.103,.911);
    box('groundCover',x,.603,z,1.074,.028,.816);
    tree(x,z,index,index<4?.742:1.368,.594);
    for(let j=0;j<15;j++) {
      const a=j*2.4,dx=Math.cos(a),dz=Math.sin(a);
      orb('groundCover',x+dx*.41,.701,z+dz*.293,.178,.127,.141);
      add(new IcosahedronGeometry(.048),'stucco',[x+dx*.432,.807,z+dz*.322],j%3?0xf9daa4:0xd97965);
    }
  }
  for(let j=-3;j<=3;j++)tree(j*7+3.095,-16.664,j+13,1.586,0);
  for(const x of layout.lamps){
    rod('alloy',[x,0,-7.16],[x,3.448,-7.16],.068,iron,.046,12);
    rod('alloy',[x,0,-7.16],[x,.622,-7.16],.125,iron,.081,12);
    for(const y of [.16,.61,3.16,3.337,3.84])add(new CylinderGeometry(y>3.3?.182:.113,y>3.3?.199:.128,.058,12),'alloy',[x,y,-7.16],brass);
    add(new SphereGeometry(.252,12,8),'light',[x,3.58,-7.16]);
    add(new CylinderGeometry(.046,.267,.159,12),'alloy',[x,3.936,-7.16],iron);
    for(const s of [-1,1])rod('alloy',[x+s*.193,3.33,-7.16],[x+s*.216,3.833,-7.16],.013,iron);
    lamp(x,3.58,-7.16,13.68,7.391);
  }
  for(const z of [-1.28,-3.55])for(let i=0;i<14;i++){
    const y=(k:number)=>3.06+.013*(k-7)**2;
    const x=(i-7)*.51;
    rod('alloy',[x,y(i),z],[x+.51,y(i+1),z],.012,iron);
    rod('alloy',[x,y(i),z],[x,y(i)-.143,z],.025,brass);
    orb('light',x,y(i)-.19,z,.072,.09);
    lamp(x,y(i)-.19,z,.531,5.23);
  }
  vehicles(studio);
  studio.build();
  const result=await saveAsset(doc,'public/assets/art/env_sidewalk.glb',200000);
  if(result.bytes>15_000_000)throw new Error('Sidewalk exceeds streaming budget');
}
