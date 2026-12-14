import { PlaneGeometry } from 'three';
import { signRect } from './materials.ts';
import type { Studio } from './studio.ts';

const ivory=0xfff8df, slate=0x313941, bronze=0xd1ad73;
const colors=[0x21554f,0x65342d,0x89bbb1,0x43623e,0x373e40,0x325841,0x683c56,0x36536a,0x567354,0x7e4d33];
const masonry=['redBrick','brownBrick','stucco','limestone','stucco','redBrick','limestone','brownBrick','redBrick','brownBrick'];

export function architecture({box,panel,rod,lamp,add,orb}:Studio) {
  function shop(x:number,z:number,f:number,id:number,w:number,retail=true) {
    const display=!retail?'windows':id===0||id===9?'displayCafe':id===3||id===8?'displayFlower':
      id===1?'display':id===6||id===7?'displayPost':'displayMarket';
    const yaw=f<0?Math.PI:0, accent=colors[id]!, stone=masonry[id]!;
    const floors=2+id%3,h=3.9+floors*2.62,door=id===0?0:1.53*f*(id%2?1:-1);
    const wall=(key:string,dx:number,y:number,q:number,width:number,height:number,depth:number,tint?:number)=>
      box(key,x+dx,y,z+f*q,width,height,depth,tint);
    const decal=(key:string,dx:number,y:number,q:number,width:number,height:number,index?:number,tint?:number)=>
      panel(key,x+dx,y,z+f*q,width,height,yaw,tint,index===undefined?undefined:signRect(index));
    // The ground floor is hollow. Short returns, brass thresholds and transoms
    // let the foreground mullions occlude a separately staged merchandise bay.
    wall(stone,0,(h+3.38)/2,-3,w-.015,h-3.38,6);
    wall('timber',0,1.73,-3.64,w-.018,3.5,4.65,accent);
    wall('paving',0,.008,-.56,w,.04,1.55);
    wall('timber',0,3.38,-.47,w,.163,1.56,accent);
    for(const s of [-1,1]){
      wall(stone,s*(w/2-.128),1.75,-.49,.251,3.5,1.61);
      wall('limestone',s*(w/2-.128),.24,.19,.278,.49,.42);
      wall('limestone',s*(w/2-.128),3.18,.15,.335,.244,.51);
      wall('timber',door+s*.617,1.38,-.21,.133,2.76,1.01,accent);
      wall('alloy',door+s*.615,1.38,.306,.035,2.76,.021,bronze);
    }
    const recess=id===0?.225:-.514;
    wall('timber',door,1.26,recess,1.16,2.52,.104,accent);
    panel(display,x+door,1.394,z+f*(recess+.076),.94,1.87,yaw,
      retail?0x93836f:0x777b88,[.25,0,.75,1]);
    wall('glass',door,1.394,recess+.096,.939,1.87,.012);
    wall('timber',door,1.094,recess+.118,.94,.062,.047,accent);
    wall('timber',door,2.284,recess+.078,.99,.062,.056,accent);
    wall('alloy',door,.094,recess+.059,1.097,.128,.037,bronze);
    wall('alloy',door+.406*f,1.012,recess+.139,.038,.376,.079,bronze);
    decal('signs',door,2.53,.375,.328,.164,12+id);
    if(retail)decal('signs',door,1.573,recess+.125,.383,.255,10);
    for(const s of [-1,1]){
      const span=w/2-.939-s*door;
      if(span<.42)continue;
      const dx=door+s*(.689+span/2);
      wall('timber',dx,.199,-.326,span,.405,1.26,accent);
      wall('limestone',dx,.414,.218,span,.082,.309);
      decal(display,dx,1.483,-1.29,span,2.18,undefined,id%3===2?0xd1ccb2:0xfffff8);
      wall('glass',dx,1.526,.195,span,2.16,.017);
      wall('timber',dx,2.151,.25,span,.064,.086,accent);
      for(let j=1;j<=2;j++)wall('timber',dx+(j/3-.5)*span,1.52,.254,.048,2.15,.096,accent);
      if(!retail)continue;
      lamp(x+dx,1.77,z+.35*f,1.26,4.35);
      wall('light',dx,2.55,-.292,span*.74,.026,.043);
      for(let row=0;row<(id===3||id===8?1:2);row++) {
        const y=.705+row*.632;
        wall('timber',dx,y,-.363,span*.93,.051,.478,0x945e44);
        for(let j=0;j<9;j++){
          if((id===0||id===9)&&j%2)continue;
          const px=dx+(j-4)*span*.097, a=Math.sin(j*23+row+id),height=.248+a*.084;
          const tint=[0xe2b080,accent,0x985f46,ivory,0x6c878b][(j+row+id)%5]!;
          if(id===0||id===9){
            // Warm crockery, saucers and individual handles in the café windows.
            const cx=x+px,cz=z-.301*f;
            rod('stucco',[cx,y+.031,cz],[cx,y+.052,cz],.093,ivory,.118,8);
            rod('stucco',[cx,y+.046,cz],[cx,y+.158,cz],.063,j%2?tint:ivory,.089,9);
            rod('stucco',[cx,y+.158,cz],[cx,y+.17,cz],.072,0x4c2b1e,.072,9);
            wall('stucco',px+.097,y+.111,-.301,.051,.063,.038,j%2?tint:ivory);
          }else if(id===3||id===8){
            wall('stucco',px,y+.145,-.336,.206,.29,.22,tint);
            orb('leaves',x+px,y+.392+a*.041,z-.304*f,.161,.198+a*.064,.15);
          }else if(id===1||id===6){
            wall('stucco',px,y+.025+height/2,-.332,span*.091,height,.20,tint);
            wall('stucco',px,y+.092,-.208,span*.091,.019,.012,bronze);
          }else{
            rod('stucco',[x+px,y+.021,z-.35*f],[x+px,y+.021+height,z-.35*f],.079,tint,.068,8);
            wall('trim',px,y+.042+height,-.35,.09,.042,.09,bronze);
          }
        }
      }
    }
    wall('timber',0,2.952,.123,w-.41,.758,.43,accent);
    wall('alloy',0,2.613,.352,w-.45,.025,.027,bronze);
    wall('alloy',0,3.293,.352,w-.45,.023,.027,bronze);
    if(retail){
      decal('signs',0,2.962,.375,Math.min(5.33,w-.726),.614,id);
      // Hanging blade has a facing on each side of its metal core.
      const lx=x+f*(w/2-.43),lz=z+f*.942;
      rod('alloy',[lx,3.041,z],[lx,3.041,z+f*1.64],.022,slate);
      for(const d of [-.397,.397])rod('alloy',[lx,3.041,lz+d],[lx,2.721,lz+d],.009,bronze);
      box('alloy',lx,2.589,lz,.066,.32,1.194,slate);
      for(const side of [-1,1])panel('signs',lx+side*.055,2.589,lz,1.14,.226,side*Math.PI/2,0xffffff,signRect(id));
      if(id!==4&&id!==7){
        const stripes=id%3===0?1:13;
        const width=(w-.52)/stripes;
        for(let j=0;j<stripes;j++) {
          const u=(j-(stripes-1)/2)*width,tint=j%2?ivory:accent;
          box('awning',x+u,3.593,z+f*.693,width,.033,1.111,tint,f*.396);
          wall('awning',u,3.29,1.203,width,.185,.034,tint);
        }
        for(const side of [-1,1]){
          const u=x+side*(w/2-.292);
          rod('alloy',[u,3.152,z+.07*f],[u,3.366,z+1.201*f],.018,slate);
        }
      }
    }else {
      // Residential transom and runner in place of a second copy of a retail sign.
      for(let i=-4;i<=4;i++){
        wall('timber',i*.465,2.944,.361,.397,.352,.037,0xb99667);
        wall('alloy',i*.465,2.944,.391,.304,.281,.032,bronze);
      }
    }
    // Three distinct upper bay rhythms and an offset parapet hide the party walls.
    const bays=id===0?4:id%3===1?2:3, span=(w-.273)/bays;
    for(let level=0;level<floors;level++){
      const y=5.155+level*2.62;
      if(id%2===0)wall('limestone',0,y-1.069,.035,w,.116,.329);
      for(let j=0;j<bays;j++){
        const u=(j-(bays-1)/2)*span,ww=span*(id%2?.675:.713);
        wall('timber',u,y,.025,ww+.089,1.876,.139,slate);
        const lit=(id*7+level*5+j*3)%7<2;
        decal('windows',u,y,.12,ww,1.769,undefined,lit?0xffeed0:0x5c7381);
        wall('limestone',u,y-.969,.117,ww+.265,.131,.391);
        wall(id%3?'limestone':'brownBrick',u,y+.986,.066,ww+.198,id%3?.14:.25,.186);
        wall('timber',u,y,.142,.052,1.816,.062,slate);
        wall('timber',u,y+.301,.142,ww,.052,.058,slate);
        if(id%3===1&&level===0){
          wall('alloy',u,y-.32,.389,ww+.19,.039,.039,slate);
          for(let k=-4;k<=4;k++)wall('alloy',u+k*ww/8,y-.638,.388,.016,.635,.016,slate);
        }
      }
    }
    wall('limestone',0,h-.203,.095,w,.23,.379);
    wall('alloy',0,h,.045,w,.119,.597,accent);
    wall(stone,0,h+.232,-.116,w,.391,.23);
    wall('limestone',0,h+.454,-.097,w,.093,.36);
    if(id%2)for(let i=0;i<13;i++)wall('limestone',(i-6)*w/13,h-.423,.106,.129,.19,.264);
  }
  shop(0,.32,-1,0,8);
  for(let i=-5;i<=5;i++){
    shop(i*5,-19,1,i===0?9:(i+10)%9,5,i===0);
    if(i)shop(Math.sign(i)*(Math.abs(i)*5+1.5),-4,-1,i<0?-i:i+4,5,Math.abs(i)<=4);
  }
  for(const s of [-1,1]) {
    const x=s*4.1;
    box('redBrick',x,4,-1.85,.3,8,4.4);
    for(let i=0;i<5;i++)box('alloy',s*3.93,1.36,-i*.84,.08,2.72,.075,bronze);
    panel('signs',s*4.161,2.31,-4.39,1.05,.263,Math.PI,0xffffff,signRect(11));
    // Rail crossings close the vista, with a shadowed tunnel for the traffic wrap.
    const bx=s*29.89;
    box('brownBrick',bx,4.54,-11.8,6.4,.849,14.68);
    for(const d of [-1,1]){
      box('brownBrick',bx,2.04,-11.8+5.961*d,6.4,4.441,3.212);
      for(let j=0;j<5;j++){
        const tx=bx+(j*1.297-2.94)*s;
        box('alloy',tx,2.01,-11.8+d*4.265,.244,4.41,.236,slate);
        box('light',tx,3.74,-11.8+d*3.96,.326,.174,.368);
        box('alloy',tx,4.007,-11.8,.197,.292,8.625,slate);
      }
      box('limestone',bx,.105,-11.8+d*4.042,6.5,.482,.723,0x938675);
    }
    // Entrance mask has a dark opening between actual abutments.
    panel('alloy',bx+s*3.124,1.916,-11.8,8.89,4.138,-s*Math.PI/2,0x151c22);
    for(const dz of [-4.79,4.79])box('limestone',bx-s*3.305,2.04,-11.8+dz,.465,4.34,.585);
    box('alloy',bx-s*3.32,4.49,-11.8,.457,.845,13.397,slate);
    for(const y of [4.12,4.91,5.475])box('alloy',bx-s*3.6,y,-11.8,.155,.067,13.397,bronze);
    for(let j=-10;j<=10;j++)box('alloy',bx-s*3.575,4.798,-11.8+j*.642,.077,1.259,.09,slate);
    for(let i=-5;i<=5;i++) {
      const h=13+(i*17+76)%13, cz=s>0?10:-31;
      box('skyline',i*7,h/2,cz,6.895,h,7);
      box('alloy',i*7+1,h+.716,cz,2.8,1.52,3.119,slate);
      const geo=new PlaneGeometry(7,h);
      add(geo,'skyline',[s*38,h/2,i*7],0xcdd5d8,[0,-s*Math.PI/2,0],true);
    }
  }
}
