import { CylinderGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import layout from '../../data/cafe-layout.json' with {type:'json'};
import specs from '../../data/chores.json' with {type:'json'};
import type { Cafe } from './cafe.ts';
import type { Economy } from '../economy/cafe.ts';
import { makeProxy } from '../interaction/proxies.ts';
import { createRng } from '../core/rng.ts';

export function stationTargets(){
  const {counter,sofa,bin,tap,scoop}=layout;
  return [
    makeProxy('water-bowl',[1.4,.13,-.7],[.5,.26,.5],['Pick up','Fill']),
    makeProxy('food-bowl',[1.9,.13,-.7],[.45,.26,.45],['Fill']),
    makeProxy('tap',[tap.x,1.22,tap.z],[.82,.62,.75],['Fill']),
    ...layout.trays.map((t,i)=>makeProxy('litter-'+(i+1),[t.x,.14,t.z],[.78,.28,.58],['Clean'])),
    makeProxy('scoop',[scoop.x,scoop.y,scoop.z],[.2,.2,.4],['Clean']),
    ...layout.tables.map((t,i)=>makeProxy('table-'+(i+1),[t.x,.8,t.z],[1.3,.26,1.3],['Sit & sip'])),
    makeProxy('counter',[counter.x,.55,counter.z],[counter.width,1.10,counter.depth],['Perks']),
    makeProxy('sofa',[sofa.x,.5,sofa.z],[sofa.width,1,sofa.depth],['Sit & read']),
    makeProxy('bin',[bin.x,bin.height/2,bin.z],[bin.radius*2,bin.height,bin.radius*2],['Empty trash'])
  ];
}
export function stationArt(cafe:Cafe,economy:Economy){
  const {scene,camera}=cafe,d=economy.data,body=document.querySelector('#play-hud')!;
  const {tap,bin}=layout;
  const pins=[
    ['Water',1.4,.35,-.7],['Food',1.9,.35,-.7],['Trash',bin.x,1.06,bin.z],
    ...layout.trays.map(t=>['Litter',t.x,.48,t.z] as const)
  ] as const;
  const marks=pins.map(([label,x,y,z])=>{
    const node=document.createElement('span');
    node.className='station-pin';node.hidden=true;
    const pie=document.createElement('i');node.append(pie,label);body.prepend(node);
    return {node,pie,point:new Vector3(x,y,z),percent:-1,px:NaN,py:NaN};
  });
  const point=new Vector3(),rng=createRng('kibble');
  const water=new Mesh(new CylinderGeometry(.16,.146,1,32),new MeshStandardMaterial({color:0x70b7c8,roughness:.12,metalness:.15}));
  const stream=new Mesh(new CylinderGeometry(.008,.012,.34,8),water.material);
  stream.position.set(tap.x,tap.y-.17,tap.z);stream.visible=false;scene.add(stream);
  const food=new InstancedMesh(new IcosahedronGeometry(.016,0),new MeshStandardMaterial({color:0xc8813a,roughness:.8}),123);
  const m=new Matrix4();
  for(let i=0;i<food.count;i++){
    const r=Math.sqrt(i/food.count)*.145,a=i*2.39996;
    m.makeScale(1,rng.range(.65,1),1).setPosition(Math.sin(a)*r,rng.range(-.006,.005)-.16*r,Math.cos(a)*r);
    food.setMatrixAt(i,m);
  }
  const dirt=new InstancedMesh(new IcosahedronGeometry(.045,1),new MeshStandardMaterial({color:0x95725a}),3);
  for(let i=0;i<3;i++)dirt.setMatrixAt(i,m.makeScale(1.2,.55,.97).setPosition((i-1)*.18,0,i===1?.10:-.07));
  scene.add(dirt);
  const bowl=cafe.object('water-bowl'),dish=cafe.object('food-bowl'),lid=cafe.object('bin-lid');
  bowl?.add(water);dish?.add(food);
  let open=0;
  return {
    empty(){open=1.6;},
    step(dt:number,filling:boolean){
      open=Math.max(0,open-dt);
      if(lid)lid.rotation.x=-1.3*Math.min(1,open*3,(1.6-open)*4);
      const h=.017+.066*Math.max(d.filled,economy.level('water'));
      water.position.y=h*.5;water.scale.y=h;
      food.position.y=.043+.046*economy.level('food');
      stream.visible=filling;
      const tray=layout.trays[d.tray]!;
      dirt.visible=economy.due('litter');dirt.position.set(tray.x,.08,tray.z);
      water.material.emissive.setHex(economy.due('water')?0x226688:0);
      food.material.emissive.setHex(economy.due('food')?0x995318:0);
      dirt.material.emissive.setHex(0x7a4422);
    },
    project(visible:boolean,carry:boolean,now:number){
      for(let i=0;i<marks.length;i++){
        const pin=marks[i]!,{node,point:p,pie}=pin;
        const level=i===2?economy.fullness(now):i<2?Number(economy.due(i?'food':'water')):
          i-3===d.tray?Math.min(1,economy.level('litter')/specs.stations.litter.glowAboveDirt):0;
        point.copy(p).project(camera);
        const hidden=!visible||point.z>1||point.z< -1||Math.abs(point.x)>.92||Math.abs(point.y)>.9||
          (i<2&&level<1)||(i===0&&carry)||camera.position.distanceToSquared(p)>16;
        if(node.hidden!==hidden)node.hidden=hidden;
        if(hidden)continue;
        const px=Math.round((point.x+1)*innerWidth*.5),py=Math.round((1-point.y)*innerHeight*.5);
        if(pin.px!==px||pin.py!==py){
          node.style.transform='translate('+px+'px,'+py+'px) translate(-50%,-50%)';
          pin.px=px;pin.py=py;
        }
        const percent=Math.floor(level*100);
        if(percent===pin.percent)continue;
        pin.percent=percent;
        pie.style.setProperty('--level',percent+'%');
        node.classList.toggle('ready',level>=1);
        node.setAttribute('aria-label',pins[i]![0]+(level>=1?' ready':' '+Math.floor(level*100)+'% full'));
      }
    },
    dispose(){
      for(const {node} of marks)node.remove();
      for(const o of [water,stream,food,dirt]){o.removeFromParent();o.geometry.dispose();if(o!==stream)o.material.dispose();}
      food.dispose();dirt.dispose();
    }
  };
}
