import { BufferGeometry, CatmullRomCurve3, CylinderGeometry, Float32BufferAttribute, TorusGeometry, TubeGeometry, Vector3 } from 'three';
import type { P, Studio } from './studio.ts';
import layout from '../../../data/downtown.json' with { type: 'json' };

const graphite=0x53585b, bright=0xe4e3da;
const profiles=[
  // length, half-width, axle distance from centre, tyre radius, height, roof tail, roof brow
  [3.92,.871,1.24,.307,1.48,-1.5,.38],
  [4.72,.919,1.42,.33,1.43,-1.02,.44],
  [4.53,.946,1.36,.366,1.74,-1.64,.46],
] as const;

export function vehicles({add,box,rod,group}:Studio) {
  function car(x:number,z:number,model:number,paint:number,dir:number,id?:number) {
    const [length,width,axle,r,height,tail,brow]=profiles[model]!;
    const half=length/2, hub=r-.14, sill=hub-.155, belt=height*.62-.14, roof=height-.14;
    const hood=half*.577, trunk=-half*(model===1?.758:.909);
    const lights=belt-.218, spacing=width*.717;
    const name='traffic'+id;
    if(id!==undefined)group(name,undefined,[0,0,0],{halfLength:half,headlightHeight:lights,headlightOffset:spacing});
    const p=(u:number,y:number,v:number):P=>[x+u*dir,y,z+v*dir];
    function part(key:string,u:number,y:number,v:number,w:number,h:number,d:number,c:number) {
      box(key,...p(u,y,v),w,h,d,c);
    }
    function line(a:P,b:P,thickness:number,c=graphite) {
      rod('trim',p(...a),p(...b),thickness,c);
    }
    // Each transverse hoop goes up the right flank and over the bonnet to the
    // opposite sill. Smooth normals follow the fender bulges and wheel cut-outs.
    function loft(key:string,rings:P[][],color:number) {
      const stride=rings[0]!.length, indices:number[]=[];
      const geo=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(rings.flat(2),3));
      for(let j=1;j<rings.length;j++)for(let k=1;k<stride;k++) {
        const a=(j-1)*stride+k-1,b=a+stride;
        indices.push(a,b,a+1,a+1,b,b+1);
      }
      geo.setIndex(indices);geo.computeVertexNormals();
      add(geo,key,[x,0,z],color,[0,dir===1?0:Math.PI,0]);
    }
    const stations=[-half,-half+.062,-half+.16,0,half-.16,half-.062,half];
    for(const side of [-1,1]) {
      for(let j=0;j<=14;j++)stations.push(side*axle+(r+.045)*Math.cos(j*Math.PI/14));
    }
    const shell=stations.sort((a,b)=>a-b).map((u):P[]=>{
      const offset=Math.abs(u)-axle, fender=Math.max(0,1-(offset/(r+.045))**2);
      const end=Math.max(0,(Math.abs(u)-half+.34)/.34)**2;
      const arch=fender>1e-6?hub+Math.sqrt(fender)*(r+.045):sill+.042*end;
      const w=width-.1*end+.018*fender;
      const top=belt-.094*end+.036*fender+.015*(1-(u/half)**2);
      const flank:P[]=[[u,arch,w-.044],[u,arch+(top-arch)*.29,w],[u,arch+(top-arch)*.73,w+.009],
        [u,top-.025,w-.022],[u,top,w-.105]];
      return [...flank,[u,top+.023,0],...flank.toReversed().map(([a,b,c]):P=>[a,b,-c])];
    });
    loft('enamel',shell,paint);
    for(const s of [-1,1]) {
      const face=half-.026;
      // Continuous radiused bumper and recessed licence panel across the nose.
      const lip=width-.109;
      const nose=[-lip-.024,-lip,-lip+.046,-lip+.138,-.314,0,.314,lip-.138,lip-.046,lip,lip+.024].map((v):P[]=>{
        const inset=Math.abs(v)>lip?.187:.055*(v/lip)**6;
        const x=half-inset;
        return [[s*(x-.13),sill+.036,v],[s*(x-.039),sill+.011,v],[s*(x+.041),sill+.038,v],
          [s*(x+.067),sill+.133,v],[s*(x+.045),sill+.168,v],[s*(x+.012),sill+.207,v],
          [s*(x+.027),belt-.14,v],[s*x,belt-.078-.029*(v/lip)**2,v],[s*(x-.144),belt-.06,v]];
      });
      loft('enamel',s===1?nose.reverse():nose,paint);
      line([s*(face+.094),sill+.16,-width+.15],[s*(face+.094),sill+.16,width-.15],.009,bright);
      part('trim',s*(half-.015),sill+.053,0,.046,.103,1.54,graphite);
      for(const k of [-1,1]){
        part('trim',s*(half+.058),sill+.086,k*.494,.039,.071,.375,0x343b3c);
        part('trim',s*(half+.084),sill+.083,k*.494,.013,.012,.32,bright);
      }
      part('trim',s*(half+.071),sill+.238,0,.024,.123,.364,bright);
      part('trim',0,sill,s*width,2*(axle-r-.045),.071,.075,graphite);
      part('trim',0,sill+.052,s*(width+.003),2*(axle-r-.05),.015,.063,bright);
      for(const along of [-1,1]) {
        const points=Array.from({length:15},(_,j)=>new Vector3(...p(along*axle+(r+.047)*Math.cos(j*Math.PI/14),
          hub+(r+.047)*Math.sin(j*Math.PI/14),s*(width+.012))));
        add(new TubeGeometry(new CatmullRomCurve3(points),16,model===2?.031:.015,4,false),'trim',[0,0,0],model===2?graphite:paint);
      }
      // Cutline, B-pillar and quarter-light, deep rocker and bright door release.
      for(const u of [-.82,-.168,.873]) {
        line([u,sill+.06,s*width],[u+.039,belt-.09,s*(width+.009)],.007);
        part('trim',u+.174,belt-.127,s*(width+.015),.165,.028,.032,u<.8?bright:paint);
      }
      line([trunk,belt,s*(width-.054)],[tail,roof-.056,s*(width-.192)],.066,paint);
      line([hood,belt,s*(width-.054)],[brow,roof-.056,s*(width-.192)],.047,paint);
      line([tail,roof-.049,s*(width-.19)],[brow,roof-.049,s*(width-.19)],.028,paint);
      line([-.205,belt,s*(width-.054)],[-.31,roof-.052,s*(width-.185)],.045);
      line([trunk,belt,s*(width-.043)],[hood,belt,s*(width-.043)],.019,bright);
      line([.83,belt,s*width],[.75,belt+.104,s*(width+.1)],.031);
      part('enamel',.75,belt+.126,s*(width+.106),.144,.088,.164,paint);
      part('trim',.676,belt+.126,s*(width+.106),.01,.064,.134,bright);
      // Wrap the lamp lenses around each corner, from a narrow strip at
      // the grille to the outer reflector that returns onto the fender.
      for(const face of [-1,1]){
        const lens=face>0?'headlight':'taillight';
        const key=id===undefined?'enamel':lens;
        const c=face>0?0xfffbe9:0xe3271d;
        const steps=[spacing-.223,spacing-.172,spacing+.091,width-.09,width-.036,width+.006];
        const lensRows=steps.map((v,j):P[]=>{
          const x=half+[.041,.053,.045,.025,-.062,-.195][j]!;
          const y=lights+[.006,0,.015,.041,.067,.072][j]!;
          const span=[.037,.052,.066,.054,.04,.021][j]!;
          return [[face*(x-.092),y-span,s*v],[face*x,y-span,s*v],[face*(x+.022),y+span*.42,s*v],
            [face*x,y+span,s*v],[face*(x-.092),y+span,s*v]];
        });
        loft(key,s===face?lensRows.reverse():lensRows,c);
        line([face*(half+.064),lights-.062,s*(spacing-.203)],
          [face*(half+.037),lights-.052,s*(spacing+.093)],.012);
      }
      for(const u of [-.71,.22]){
        part('upholstery',u,belt-.14,s*.37,.194,.566,.544,0x464644);
        part('upholstery',u-.016,belt+.19,s*.37,.144,.164,.29,0x53514f);
      }
    }
    part('trim',half+.019,lights-.016,0,.048,.148,.794,graphite);
    part('trim',-half-.016,lights-.014,0,.041,.014,1.012,bright);
    part('trim',-half-.017,lights-.19,0,.043,.013,1.411,graphite);
    for(let j=0;j<3;j++)part('trim',half+.047,lights-.062+j*.049,0,.012,.013,.743-j*.027,bright);
    part('trim',0,sill+.041,0,2*(axle-r),.074,width*1.8,graphite);
    part('upholstery',hood-.209,belt,0,.42,.131,width*1.72,graphite);
    // Sloping greenhouse, raked glass and a separate rain gutter around the roof.
    const deck=(u:number,y:number,w:number,camber:number):P[]=>[
      [u,y-.039,w],[u,y,w-.078],[u,y+camber,0],[u,y,-w+.078],[u,y-.039,-w]];
    const lower=width-.046,upper=width-.183;
    loft('windscreen',[deck(trunk,belt,lower,.013),deck(tail,roof-.02,upper,.042),
      deck(brow,roof-.02,upper,.042),deck(hood,belt,lower,.013)],0xadd9ea);
    loft('enamel',[deck(tail-.028,roof,upper+.016,.038),deck((tail+brow)/2,roof+.024,upper+.022,.043),
      deck(brow+.028,roof,upper+.016,.038)],paint);
    for(const s of [-1,1]) {
      const side=([u,y,w]:P):P=>[u,y,s*w];
      loft('windscreen',[[trunk,tail],[hood,brow]].map(([a,b])=>{
        const edge=[side([a!,belt-.022,lower]),side([b!,roof-.032,upper])];
        return s===1?edge:edge.reverse();
      }),0x95becc);
      if(model===2)line([tail+.16,roof+.05,s*.6],[brow-.05,roof+.05,s*.6],.027,graphite);
    }
    for(const along of [-1,1]) {
      const centre=p(along*axle,hub,0);
      if(id!==undefined)group((along>0?'front':'rear')+id,name,centre,{wheelRadius:r});
      for(const sign of [-1,1]) {
        const side=dir*sign;
        const [u,y,v]=id===undefined?centre:[0,0,0];
        const face=v+side*(width+.008);
        function disc(key:string,radius:number,depth:number,inset:number,c:number) {
          add(new CylinderGeometry(radius,radius,depth,20),key,[u,y,face-side*inset],c,[Math.PI/2,0,0]);
        }
        disc('tire',r,.206,.112,0xffffff);
        add(new TorusGeometry(r*.824,r*.137,6,24),'tire',[u,y,face],0xffffff);
        disc('trim',r*.679,.025,.002,0x4e5153);
        disc('trim',r*.477,.018,-.016,0x878785);
        disc('trim',r*.18,.062,-.037,bright);
        add(new TorusGeometry(r*.624,.014,5,20),'trim',[u,y,face+side*.039],bright);
        for(let j=0;j<5+model;j++) {
          const a=j*2*Math.PI/(5+model);
          box('trim',u+Math.cos(a)*r*.346,y+Math.sin(a)*r*.346,face+side*.042,r*.566,.04,.039,bright,0,0,a);
        }
      }
    }
    group('block');
  }
  [-17,-9,6,15].forEach((x,i)=>car(x,-8.86,[0,2,1,0][i]!,[0x91b5a6,0xf8eedd,0x507f99,0xb7725a][i]!,1));
  layout.cars.forEach(({speed},i)=>car(0,0,i?2:1,i?0xc85e44:0x60989d,Math.sign(speed),i));
}
