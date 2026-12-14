import chores from '../../data/chores.json' with {type:'json'};
import type { Settings } from '../input/settings.ts';

const clumps=[[110,77],[205,139],[288,85]] as const;
type Stage='pour'|'scoop'|'tip'|'rake';
const steps:Record<Stage,string>={
  pour:'Tilt the bag to fill the bowl to the dotted line.',
  scoop:'Drag the scoop through all three clumps.',
  tip:'Move the loaded scoop over the bin to tip it in.',
  rake:'Sweep the rake across the tray to level it.',
};
const labels:Record<Stage,string>={pour:'Tilt bag',scoop:'Scoop next clump',tip:'Tip into bin',rake:'Rake across'};
const fill=chores.stations.food;
export function worktop(kind:'food'|'litter',settings:Settings,done:()=>void,cancel:()=>void,cue:(id:'kibble'|'scoop'|'bin')=>void){
  const modal=document.createElement('dialog');
  modal.className='glass worktop';modal.setAttribute('aria-label',kind==='food'?'Fill the food bowl':'Clean the litter box');
  modal.innerHTML='<button class="close icon-button" aria-label="Put tools away">×</button><div class="eyebrow">A LITTLE HELP</div><h2></h2><canvas width="1000" height="440"></canvas><p aria-live="polite"></p><button class="primary"></button>';
  document.body.append(modal);
  const canvas=modal.querySelector('canvas')!,c=canvas.getContext('2d')!,button=modal.querySelector<HTMLButtonElement>('.primary')!;
  c.scale(2,2);
  modal.querySelector('h2')!.textContent=kind==='food'?'Dinner is served':'Fresh litter';
  let stage:Stage=kind==='food'?'pour':'scoop',progress=0,tilt=0,x=225,y=170,drag=false,auto=false,mask=0,last=0;
  const message=()=>{modal.querySelector('p')!.textContent=steps[stage];button.textContent=labels[stage];};
  const rect=(x:number,y:number,w:number,h:number,r:number,color:string)=>{
    c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
  };
  const dot=(x:number,y:number,r:number,color:string)=>{
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
  };
  function draw(){
    c.clearRect(0,0,500,220);
    rect(0,0,500,220,21,'#e4c59d');
    for(let i=0;i<5;i++)rect(0,i*50,500,1,0,'#b1865438');
    if(stage==='pour'){
      c.save();c.translate(178,77);c.rotate(tilt*1.6-.85);
      rect(-106,-115,120,118,12,'#27665b');rect(-106,-113,120,9,3,'#6da18a');
      dot(-46,-58,33,'#fff3d8');dot(-46,-50,14,'#d47e50');
      for(let i=0;i<3;i++)dot(-59+i*13,-68+Math.abs(i-1)*5,5.5,'#d47e50');
      c.restore();
      if(tilt>.15)for(let i=0;i<12;i++){
        const t=(progress*9+i/12)%1;
        dot(183+80*t,76+84*t*t+Math.sin(i)*4,4,'#8c4527');
      }
      rect(142,157,215,49,28,'#9f4e39');rect(135,154,230,14,7,'#de8968');
      rect(144,157,212,5,2,'#663524');
      for(let i=0;i<Math.floor(progress*170);i++)dot(155+(i*37)%190,157-Math.floor(i/23)*4,4,(i%3)?'#a95a30':'#cc8142');
      c.strokeStyle='white';c.lineWidth=2;c.setLineDash([6,4]);c.beginPath();c.moveTo(130,130);c.lineTo(370,130);c.stroke();c.setLineDash([]);
      rect(439,31,19,160,10,'#fffbeb');rect(442,188-154*progress/fill.fillLine,13,154*progress/fill.fillLine,7,'#308c77');
    }else{
      rect(24,25,330,178,42,'#396f68');rect(23,18,330,176,42,'#80b9a7');rect(36,30,303,152,34,'#487369');rect(42,37,291,140,28,'#e0d5bc');
      for(let i=0;i<600;i++)dot(55+i*57%266,49+i*37%116,1+(i%3)*.33,i%2?'#bba98d':'#f1e5cc');
      clumps.forEach(([u,v],i)=>{if(!(mask&(1<<i)))for(let j=0;j<8;j++)dot(u+Math.cos(j)*9,v+Math.sin(j)*8,8,j%2?'#a08c70':'#937c60');});
      rect(389,49,84,125,38,'#285c57');rect(395,57,72,108,32,'#143b38');
      if(stage==='tip'){c.strokeStyle='#fffadf';c.lineWidth=4;c.stroke();}
      if(stage==='rake')for(let i=0;i<7;i++)rect(52,57+i*16,265*progress,3,2,'#c5b497');
      c.save();c.translate(x,y);c.rotate(stage==='rake'?0:-.62);
      rect(-7,8,14,108,7,'#8f5327');
      if(stage==='rake'){rect(-5,-52,10,110,4,'#eebf6d');for(let i=0;i<7;i++)rect(-14,-51+i*16,18,7,3,'#fbe1a3');}
      else{
        rect(-28,-25,56,55,11,'#ffdf99');
        for(let i=-1;i<=1;i++)rect(i*13-3,-15,6,34,3,'#b38a4a');
        for(let i=0;i<3;i++)if(mask&(1<<i))dot(-14+i*14,i%2*13-7,9,'#92795d');
      }
      c.restore();
    }
  }
  function move(u:number,v:number){
    x=u;y=v;
    if(stage==='pour'){tilt=Math.max(0,Math.min(1,(u-75)/110));return;}
    if(stage==='scoop'){
      clumps.forEach(([a,b],i)=>{if(!(mask&(1<<i))&&Math.hypot(u-a,v-b)<39){mask|=1<<i;cue('scoop');}});
      if(mask===7){stage='tip';message();}
    }else if(stage==='tip'&&u>380&&v>36&&v<182){
      stage='rake';progress=0;last=0;mask=7;message();cue('bin');
    }else if(stage==='rake'&&u>=40&&u<=340&&v>=30&&v<=180){
      if(last)progress+=Math.abs(last-u)/255;
      last=u;
    }
    draw();
  }
  const point=(event:PointerEvent)=>{
    const b=canvas.getBoundingClientRect();
    move((event.clientX-b.x)*500/b.width,(event.clientY-b.y)*220/b.height);
  };
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);auto=false;drag=true;point(e);if(stage==='pour')cue('kibble');};
  canvas.onpointermove=e=>{if(drag)point(e);};
  canvas.onlostpointercapture=()=>{drag=false;last=0;if(!auto&&!settings.holdToggle)tilt=0;};
  button.onclick=()=>{
    if(stage==='pour'){auto=true;tilt=1;cue('kibble');}
    else if(stage==='scoop'){const p=clumps.find((_,i)=>!(mask&(1<<i)))!;move(p[0],p[1]);}
    else if(stage==='tip')move(430,100);
    else auto=true;
  };
  modal.oncancel=e=>{e.preventDefault();cancel();};
  modal.querySelector('button')!.onclick=cancel;
  message();draw();modal.showModal();
  return {step(dt:number){
    if(stage==='pour'&&tilt>0){progress+=dt*tilt*fill.fillLine/fill.pourSeconds;draw();}
    else if(stage==='rake'&&auto){progress+=dt;x=55+264*progress;y=105;draw();}
    if(progress+1e-7>=(stage==='pour'?fill.fillLine:1))done();
  },close(){modal.close();modal.remove();}};
}
