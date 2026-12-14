import cats from '../../data/cats.json' with {type:'json'};
import rules from '../../data/economy.json' with {type:'json'};
import type { Ledger } from '../economy/cafe.ts';
import type { Cast } from '../cats/resident.ts';
import { harnessAvailability } from '../cats/harness.ts';
import { portrait, type cafeHud } from './cafe-hud.ts';
import './walk.css';

const stories:Record<string,string>={
  mochi:'A friendly explorer. Every rustle deserves a look.',
  waffles:'Takes the scenic route, with plenty of stops beside you.',
  biscuit:'Follows intriguing scents from one shop window to the next.',
  juniper:'Quick on the move. Watch for leaves dancing in the wind.',
  pepper:'Feels safest tucked away inside the café.',
  clementine:'Still too young for a harness.',
  pixel:'A homebody who loves company on the sofa.',
  duchess:'Prefers a nap in a familiar sunny corner.'
};
const reasons={indoor:'Staying in',bond:'Getting to know you',busy:'Busy just now',needs:'Needs a break',ready:'Open to a walk'};
const hints={indoor:'We can spend time together here instead.',bond:'Try a slow blink or a little play together first.',
  busy:'Let’s wait until they’re free.',needs:'A quiet moment comes first.',ready:'I’ll fit the harness if they say yes.'};

export function chooseWalker(hud:ReturnType<typeof cafeHud>,cast:Cast|null,d:Ledger,selected:string|undefined,
  preview:(id:string)=>void,sync:()=>void,start:(id:string)=>void,study:boolean){
  const cost=rules.perks.harness.cost;
  const status=(id:string)=>{
    const brain=cast?.residents.find(r=>r.id===id)?.brain;
    if(!brain)return 'busy';
    const reason=harnessAvailability(brain);
    return study&&reason!=='indoor'?'ready':reason;
  };
  const residents=cats.cats.slice().sort((a,b)=>Number(b.harness==='onceBonded')-Number(a.harness==='onceBonded'));
  const first=selected??residents.find(c=>status(c.id)==='ready')?.id??'mochi';
  const {dialog}=hud;
  dialog.classList.add('walk-shop');
  hud.panel('Harness walk',`<div class="walk-grid">${residents.map(c=>
    `<button data-walker="${c.id}">${portrait(c)}<strong>${c.name}</strong><small></small></button>`).join('')}</div>
    <div class="walk-details" aria-live="polite"><p></p><small></small></div>
    <div class="walk-actions"><button id="preview" class="icon-button">Free preview</button><button class="primary" id="purchase"></button></div>`,()=>{
    clearInterval(timer);dialog.classList.remove('walk-shop');sync();
  });
  const buttons=dialog.querySelectorAll<HTMLButtonElement>('[data-walker]');
  const invite=dialog.querySelector<HTMLButtonElement>('#purchase')!;
  const detail=dialog.querySelector('.walk-details')!;
  let current=first;
  function refresh(){
    for(const b of buttons){
      const id=b.dataset.walker!,state=status(id),label=b.querySelector('small')!;
      if(label.textContent!==reasons[state]){label.textContent=reasons[state];b.dataset.state=state;}
      b.setAttribute('aria-pressed',String(id===current));
    }
    const state=status(current),name=residents.find(c=>c.id===current)!.name;
    const copy=stories[current]+' '+hints[state];
    if(detail.firstChild!.textContent!==copy)detail.firstChild!.textContent=copy;
    const receipt=d.cash<cost?'You need C$'+(cost-d.cash)+' more. Help with a chore to earn it.':
      'C$'+(d.cash-cost)+' left after departure. One outing, as long as you like.';
    if(detail.lastChild!.textContent!==receipt)detail.lastChild!.textContent=receipt;
    invite.disabled=state!=='ready'||d.cash<cost;
    const label='Invite '+name+' · C$'+cost;
    if(invite.textContent!==label)invite.textContent=label;
  }
  const timer=window.setInterval(refresh,1000);
  for(const b of buttons)b.onclick=()=>{current=b.dataset.walker!;refresh();};
  invite.onclick=()=>{
    refresh();
    if(!dialog.open||invite.disabled)return;
    dialog.close();start(current);
  };
  dialog.querySelector<HTMLButtonElement>('#preview')!.onclick=()=>{dialog.close();preview('harness');};
  refresh();
}

export function walkingControls(stop:()=>void,crouch:()=>boolean,reassure:()=>void,invite:()=>void){
  const el=document.createElement('section');
  el.id='walking';el.hidden=true;
  el.innerHTML='<div class="glass" role="status"><strong></strong><span></span></div><nav class="glass" aria-label="Walk controls"><button aria-pressed="false" aria-keyshortcuts="C">Crouch</button><button aria-keyshortcuts="R">Reassure</button><button aria-keyshortcuts="I">Invite attention</button><button aria-keyshortcuts="Escape"></button></nav>';
  document.querySelector('#play-hud')!.append(el);
  const buttons=el.querySelectorAll('button');
  const lower=buttons[0]!,back=buttons[3]!;
  lower.onclick=()=>{const down=crouch();lower.setAttribute('aria-pressed',String(down));lower.textContent=down?'Stand':'Crouch';};
  buttons[1]!.onclick=reassure;buttons[2]!.onclick=invite;back.onclick=stop;
  document.addEventListener('keydown',e=>{
    if(el.hidden||e.repeat||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]'))return;
    const b=buttons[['c','r','i'].indexOf(e.key.toLowerCase())];
    if(b&&!b.hidden)b.click();
  });
  return {
    message(text:string){el.querySelector('span')!.textContent=text;},
    show(name:string,outside:boolean,returning=false){
      el.hidden=false;
      el.querySelector('strong')!.textContent=name+' · '+(outside?'Linden Row':'Tuxedo Café');
      for(const b of buttons)b.hidden=b!==back&&(!outside||returning);
      back.textContent=outside?'Head back inside':'Cancel';
      if(!outside){lower.setAttribute('aria-pressed','false');lower.textContent='Crouch';}
    },
    hide(){el.hidden=true;}
  };
}
