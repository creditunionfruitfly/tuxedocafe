import { Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { parseTier, TIER_CONFIG } from '../core/tiers.ts';
import { createRenderer } from '../render/renderer.ts';
import { FixedLoop, FIXED_STEP } from '../core/loop.ts';
import { createRng } from '../core/rng.ts';
import { barista } from '../render/barista.ts';
import { MavenMotion, motionNames, type MavenPose } from '../anim/maven-motion.ts';
import { moods } from '../ui/maven-topics.ts';
import { portrait } from '../ui/maven-chat.ts';
import { selector } from './inspection.ts';
import { createCafe } from './cafe.ts';
import { loadCast } from '../cats/resident.ts';
import { demonstration } from '../maven/demo.ts';
import rules from '../../data/maven-shift.json' with {type:'json'};
import './maven-studio.css';

const modes=['Turntable','Face','Clothing','Motions','Expressions','Cuddle','Chores','Aisle'];
export async function studio(query:URLSearchParams){
  const body=document.body,stats=body.dataset;
  stats.phase='lookdev';body.classList.add('maven-studio');
  const tier=parseTier(query.get('tier'))??'desktop';
  const mode=modes.find(m=>m.toLowerCase()===query.get('view'))??'Turntable';
  const demo=modes.indexOf(mode)>=5;
  const canvas=document.querySelector<HTMLCanvasElement>('#view')!;
  const display=createRenderer(canvas);display.configure(tier);
  const review=document.createElement('section');review.id='fitting';
  review.innerHTML='<header><small>TUXEDO CAFÉ &nbsp; / &nbsp; CHARACTER STUDIO</small><h1>Maven</h1><output>Loading the studio…</output></header><nav></nav><div class="plates"></div><div class="transport"></div>';
  body.append(review);
  const readout=review.querySelector('output')!,nav=review.querySelector('nav')!,transport=review.querySelector<HTMLElement>('.transport')!;
  const reload=(key:string,value:string)=>{
    const url=new URL(location.href);url.searchParams.set(key,value);location.assign(url.href);
  };
  nav.append(selector('View',modes,mode,v=>reload('view',v.toLowerCase())),selector('Tier',Object.keys(TIER_CONFIG),tier,v=>reload('tier',v)));
  const model=await barista(tier,true,demo).catch(()=>null);
  if(!model){readout.textContent='This model could not load. Try a different tier.';return;}
  const {root,scene:character}=model;
  const motion=new MavenMotion(root,tier);
  const cafe=demo?createCafe(display.renderer,{lifebreather:true,timeMinutes:()=>780}):null;
  if(cafe)await cafe.load(tier);
  const scene=cafe?.scene??new Scene(),camera=cafe?.camera??new PerspectiveCamera(24,1,.01,40);
  const cast=demo?await loadCast(tier,createRng('cafe'),display.renderer,true):null;
  const run=cast?demonstration(mode.toLowerCase(),cast):null;
  if(cast&&cafe){
    for(const cat of cast.residents){scene.add(cat.root);cat.render(0);}
    cafe.setResidents(cast.residents);
    cafe.lightHand(character);
  }else{
    scene.background=new Color('#e9e3d8');
    scene.add(new HemisphereLight(0xfff8f0,0xf0d9bb,1.55));
    for(const [color,intensity,x,y,z] of [[0xfff9ed,2,-3,4,5],[0xdceaff,.7,3,0,2],[0xffefcd,2.6,2,2,-3]] as const){
      const light=new DirectionalLight(color,intensity);light.position.set(x,y,z);scene.add(light);
    }
  }
  scene.add(root);
  const orbit=new OrbitControls(camera,canvas);
  const face=mode==='Face'||mode==='Expressions',bust=mode==='Clothing';
  const height=face?1.545:bust?1.14:.86;
  orbit.target.set(0,height,face?.04:0);
  const frame=(degrees:number)=>{
    const pitch=Math.max(-70,Math.min(70,degrees))*Math.PI/180;
    const radius=face?.87:bust?2.12:5;
    camera.position.set(0,height+radius*Math.sin(pitch),orbit.target.z+radius*Math.cos(pitch));
    orbit.update();
  };
  frame(Number(query.get('elevation'))||0);
  if(demo){
    camera.fov=mode==='Cuddle'?46:62;
    if(mode==='Cuddle'){camera.position.set(2.05,1.32,2.65);orbit.target.set(.28,.85,1.25);}
    else{camera.position.set(-.25,2.87,2.7);orbit.target.set(-.5,.7,-2.35);}
  }
  orbit.enablePan=true;orbit.minDistance=.23;orbit.maxDistance=12;orbit.update();
  let angle=Number(query.get('angle'))||0,paused=query.get('play')==='0',reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let spin=mode==='Turntable'&&!query.has('angle')&&!reduced&&!paused,elapsed=0;
  const pose:MavenPose={action:motionNames.find(v=>v===query.get('clip'))??'idle',actionSeconds:0,speed:0,lift:0,target:null,gaze:null,
    mood:moods.find(v=>v===query.get('mood'))??'neutral',scale:1};
  const button=(where:Element,text:string,fn:(b:HTMLButtonElement)=>void)=>{
    const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=()=>fn(b);where.append(b);return b;
  };
  const focus=new Vector3(),target=new Vector3();
  const update=()=>{
    if(run){
      const s=run.shift;
      pose.action=s.action;pose.actionSeconds=s.actionSeconds;pose.speed=s.speed;pose.lift=s.lift;pose.scale=s.cuddle?.scale??1;
      pose.mood=s.cuddle?'affectionate':s.action==='idle'?'welcoming':'focused';
      pose.target=s.target?target.set(s.target.x-s.x,s.target.y,s.target.z-s.z).applyAxisAngle(up,-s.yaw):null;
      pose.gaze=pose.target;
    }else{
      pose.speed=pose.action==='walk'?rules.speed:0;
      pose.lift=pose.action==='cradle'?1:pose.action==='rise'?Math.min(1,pose.actionSeconds/rules.cuddle.rise):pose.action==='lower'?Math.max(0,1-pose.actionSeconds/rules.cuddle.lower):0;
    }
    motion.step(FIXED_STEP,pose,reduced);
  };
  const up=new Vector3(0,1,0);
  function settle(){
    motion.reset();pose.actionSeconds=0;
    for(let i=0;i<12;i++)update();
  }
  const plates=review.querySelector('.plates')!;
  if(!demo){
    const choose=(name:string)=>{pose.action=name;settle();};
    const react=(m:string)=>{pose.mood=m;settle();};
    const clips=selector('Animation',motionNames,pose.action,choose),emotions=selector('Expression',moods,pose.mood,react);
    nav.append(clips,emotions);
    nav.append(selector('Material',['Paint','Wireframe','Clay'], 'Paint',v=>{
      character.traverse(n=>{
        if(n instanceof Mesh&&n.material instanceof MeshStandardMaterial){
          const mat=n.material;
          mat.userData.paint??=mat.map;mat.map=v==='Clay'?null:mat.userData.paint;
          mat.wireframe=v==='Wireframe';mat.needsUpdate=true;
        }
      });
    }));
    if(mode==='Expressions'){
      plates.classList.add('expressions');
      for(const mood of moods){
        const b=button(plates,mood,()=>{emotions.value=mood;react(mood);});
        const p=document.createElement('i');portrait(p,mood);b.prepend(p);
      }
    }else if(mode==='Motions'){
      for(const name of motionNames)button(plates,name,()=>{clips.value=name;choose(name);});
    }else{
      const sample=document.createElement('div');sample.className='maven-face';sample.setAttribute('role','img');
      portrait(sample,pose.mood);plates.append(sample);
      emotions.addEventListener('change',()=>portrait(sample,pose.mood));
    }
    const rotate=button(transport,spin?'Stop spin':'Spin',b=>{
      spin=!spin;b.textContent=spin?'Stop spin':'Spin';
      if(spin&&paused)play.click();
    });
    const rotateStep=(step:number)=>{spin=false;rotate.textContent='Spin';angle=(Math.round(angle/15)*15+step+360)%360;};
    button(transport,'−15°',()=>rotateStep(-15));button(transport,'+15°',()=>rotateStep(15));
    if(face){
      button(transport,'Profile',()=>{angle=90;rotateStep(0);frame(0);});
      button(transport,'Above',()=>{angle=0;rotateStep(0);frame(55);});
      button(transport,'Front',()=>{angle=0;rotateStep(0);frame(0);});
    }
    button(transport,reduced?'Motion reduced':'Full motion',b=>{reduced=!reduced;settle();b.textContent=reduced?'Motion reduced':'Full motion';});
    settle();
  }
  const play=button(transport,paused?'Play':'Pause',b=>{paused=!paused;b.textContent=paused?'Play':'Pause';});
  button(transport,'Restart',()=>location.reload());
  function clean(){review.classList.toggle('clean');}
  button(transport,'Hide · H',clean);
  window.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='h')clean();});
  if(query.has('clean'))clean();
  const loop=new FixedLoop(dt=>{
    if(paused||document.hidden)return;
    elapsed+=dt;
    if(spin)angle=(angle+dt*20)%360;
    if(run)run.step(dt);
    else pose.actionSeconds+=dt;
    update();
  },alpha=>{
    if(run&&cast&&cafe){
      const s=run.shift;
      root.position.set(s.previousX+(s.x-s.previousX)*alpha,0,s.previousZ+(s.z-s.previousZ)*alpha);
      root.rotation.y=s.previousYaw+alpha*Math.atan2(Math.sin(s.yaw-s.previousYaw),Math.cos(s.yaw-s.previousYaw));
      for(const cat of cast.residents)cat.render(alpha);
      cast.view?.(camera,cafe.lightHand,true,tier);
      cafe.updateLighting(camera.position.x,camera.position.y,camera.position.z);cafe.updateShadows(tier);
    }else root.rotation.y=angle*Math.PI/180;
    camera.aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);camera.updateProjectionMatrix();
    orbit.update();
    const depth=demo?focus.copy(root.position).setY(.9):orbit.target;
    display.render(scene,camera,camera.position.distanceTo(depth));
    const info=display.renderer.info.render;
    stats.drawCalls=String(info.calls);stats.triangles=String(info.triangles);
    stats.maven=pose.action;stats.ready='true';stats.mood=pose.mood;
    const elevation=face?'elevation '+Math.round(90-orbit.getPolarAngle()*180/Math.PI)+'° · ':'';
    const note='LOD '+model.lod+' · '+model.triangles.toLocaleString('en-US')+' triangles · '+(demo?elapsed.toFixed(1)+' s · '+pose.action:elevation+Math.round(angle)+'°');
    if(readout.textContent!==note)readout.textContent=note;
  });
  document.addEventListener('visibilitychange',()=>{loop.reset();if(!paused)motion.reset();});
  display.renderer.setAnimationLoop(t=>loop.frame(t));
  window.addEventListener('pagehide',ev=>{
    if(ev.persisted)return;
    display.renderer.setAnimationLoop(null);orbit.dispose();motion.dispose();model.dispose();
    run?.dispose();cast?.dispose();cafe?.dispose();display.dispose();
  });
}
