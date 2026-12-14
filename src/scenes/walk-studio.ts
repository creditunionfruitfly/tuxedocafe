import { Vector3, type PerspectiveCamera } from 'three';
import tuning from '../../data/harness.json' with {type:'json'};
import type { Resident } from '../cats/resident.ts';
import type { Discovery,HarnessWalk } from '../cats/harness.ts';
import type { Player } from './player.ts';
import { selector } from './inspection.ts';

const encounters:Discovery[]=['planter','door','bench','window','leaf','lamp'];
const views=['outing','fitting','gait','leash',...encounters];
const angles=['player','front','side','above','pavement'];
export function walkStudio(params:URLSearchParams,player:Player){
  const cat=params.get('cat')??'',selected=Object.hasOwn(tuning.walkers,cat)?cat:'';
  const view=params.get('view')??'outing';
  const angle=params.get('angle')??(view==='gait'?'side':'player');
  const directed=angle!=='player'&&angles.includes(angle);
  const panel=document.createElement('nav');
  panel.id='walk-studio';panel.className='glass';
  const change=(key:string)=>(value:string)=>{
    const url=new URL(location.href);
    if(!params.has('cat')&&document.body.dataset.walker)url.searchParams.set('cat',document.body.dataset.walker);
    if(key==='view')url.searchParams.delete('angle');
    if(value==='choose')url.searchParams.delete(key);else url.searchParams.set(key,value);
    location.assign(url.href);
  };
  let paused=false,inspected=false,displayed=selected;
  const pause=document.createElement('button');
  const toggle=()=>{paused=!paused;pause.textContent=paused?'Resume':'Pause';};
  pause.textContent='Pause';pause.onclick=toggle;
  const reset=document.createElement('button');reset.textContent='Replay';reset.onclick=()=>location.reload();
  panel.append(selector('Resident',['choose',...Object.keys(tuning.walkers)],selected||'choose',change('cat')),
    selector('Study',views,view,change('view')),selector('Camera',angles,angle,change('angle')),
    selector('Lighting',['06:00','12:00','18:00','20:00','00:00'],params.get('time')??'12:00',change('time')),pause,reset);
  document.body.append(panel);
  const target=new Vector3();
  return {
    selected,directed,view,
    get paused(){return paused;},
    resume(){if(paused)toggle();},
    update(walk:HarnessWalk){
      if(displayed!==walk.brain.id)panel.querySelector('select')!.value=displayed=walk.brain.id;
      if(!inspected&&view==='fitting'&&walk.phase==='fitting'&&walk.progress>.82){
        inspected=true;toggle();
      }
    },
    enter(walk:HarnessWalk){
      if(view==='gait'||view==='leash')walk.studyGait();
      else if(encounters.includes(view as Discovery)){
        const p=walk.studyEncounter(view as Discovery);
        if(p){player.x=p.x;player.z=p.z;player.park();}
      }
    },
    step(walk:HarnessWalk){
      if(view==='leash'&&walk.phase==='exploring'){
        const r=1.24+.68*Math.sin(walk.seconds*1.1),m=walk.brain.mover;
        player.x=m.x-r;player.z=-5.81;player.park();
        player.yaw=-Math.PI/2;player.pitch=-Math.atan2(1.36,r);
      }else if(view==='gait'&&walk.phase==='exploring'){
        player.x=walk.brain.mover.x;player.z=-6.76;player.park();
        player.yaw=Math.PI;player.pitch=-.88;
      }
    },
    frame(camera:PerspectiveCamera,cat:Resident){
      const {position:p,rotation,scale}=cat.root;
      const a=rotation.y+(angle==='front'?0:Math.PI/2),s=scale.x,r=angle==='above'?.01:angle==='pavement'?.72:.86;
      const y=angle==='above'?1.1:angle==='pavement'?.073:angle==='front'?.29:.35;
      camera.position.set(p.x+Math.sin(a)*r*s,p.y+y*s,p.z+Math.cos(a)*r*s);
      camera.lookAt(target.set(p.x,p.y+.185*s,p.z));
    }
  };
}
