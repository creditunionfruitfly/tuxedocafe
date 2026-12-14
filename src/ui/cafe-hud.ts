import rules from '../../data/economy.json' with {type:'json'};
import cats from '../../data/cats.json' with {type:'json'};
import {jobs,perks,type Economy,type Job,type Perk} from '../economy/cafe.ts';
import './cafe-hud.css';

export const titles={harness:'Harness walk',coffee:'Cappuccino',catnip:'Catnip',laser:'Laser pointer',feather:'Feather wand',reading:'Quiet reading'};
const descriptions={
 coffee:'A warm cup and a quiet table. Stay as long as you like. A friend might join you.',
 catnip:'Place a fragrant bag on an open spot. Each interested cat can enjoy it once this visit.',
 laser:'Guide the dot along the floor for two minutes. Finish with a toy mouse they can catch.',
 feather:'Sweep the wand to invite a chase. Three minutes of play with a catch at the end.'
};
const lessons=[
 ['Welcome to the café','You have C$'+rules.player.stipend+' to spend. Helping the regulars earns more. Start with the blue water bowl.'],
 ['Water the regulars','Pick up the blue bowl. Carry it to the tap, choose Fill, then return it to its mat.'],
 ['Serve breakfast','Choose Fill at the terracotta food bowl. Tilt the bag to pour kibble to the line.'],
 ['Tidy the litter','Choose Clean at the glowing tray. Scoop the clumps, tip them into the bin and rake the litter level.'],
 ['Take out the trash','The bin beside the bar fills every real hour, even while you’re away. Empty it for C$'+rules.trash.pays+'.'],
 ['Take a little time','Find Perks at the counter or in a cat’s menu. Sit at a table for coffee or read on the sofa for free.']
] as const;
const jobTitle={water:'Water',food:'Food',litter:'Litter'};
function fmt(n:number){const s=Math.max(0,Math.ceil(n));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
export function portrait(cat:typeof cats.cats[number]){
  const coat=cat.model.coat.palette.base??cat.model.coat.palette.black,bib=cat.model.coat.palette.white??cat.model.coat.palette.pale??cat.model.coat.palette.belly??cat.model.coat.palette.orange??'#fff6ea';
  return `<svg aria-hidden="true" viewBox="0 0 60 60"><circle cx="30" cy="30" r="29" fill="#cce7dd"/><path fill="${coat}" d="M10 30L9 9Q16 8 25 18H36Q46 9 51 10L50 30C63 61 -2 61 10 30Z"/><path d="M13 15L15 26L21 21M47 15L45 26L39 21" fill="#d09288"/><ellipse cx="30" cy="42" rx="14" ry="9" fill="${bib}"/>${[21,39].map(x=>`<circle cx="${x}" cy="32" r="5" fill="${cat.model.eyes.iris}"/><ellipse cx="${x}" cy="32" rx="2.5" ry="4" fill="#172a29"/><circle cx="${x-1}" cy="30" r="1" fill="white"/>`).join('')}<path d="M26 38h8l-4 4" fill="#bc7675"/><path d="M30 42q-3 4 -6 1m6 -1q3 4 6 1" stroke="#644f4b" fill="none"/></svg>`;
}
export function cafeHud(economy:Economy,save:()=>void,go:(place:string)=>void,stop:()=>void,walk=false){
  const d=economy.data,hud=document.querySelector('#play-hud')!,card=document.querySelector<HTMLElement>('#chore-card')!;
  const get=(id:string)=>document.getElementById(id)!;
  card.innerHTML='<div class="eyebrow">A LITTLE HELP <small id="lesson-index"></small></div><button id="dismiss-guide" aria-label="Dismiss tutorial">×</button><strong></strong><p id="task-copy"></p><progress id="water-progress" max="1" value="0" hidden></progress><div class="lesson-actions"><button id="find-task">Find bowl</button><button id="next-task">Next</button></div>';
  hud.insertAdjacentHTML('beforeend',`<section id="wallet" class="glass hud-card" hidden><div class="cash"><i>C$</i><b id="balance"></b></div><small id="stipend"></small><div class="tasks">${jobs.map(j=>`<button id="find-${j}">${jobTitle[j]} <span></span></button>`).join('')}<button id="find-bin">Trash <span></span></button></div><nav><button id="open-perks">Perks</button><button id="residents">Journal</button></nav></section><div id="activity" class="glass" hidden><span></span><button class="icon-button" id="stop-activity"></button></div>`);
  get('controls').insertAdjacentHTML('beforeend','<button class="icon-button" id="resume-guide">A little help</button>');
  const dialog=document.createElement('dialog');dialog.className='glass shop';document.body.append(dialog);
  const progress=get('water-progress') as HTMLProgressElement;
  let rendered=-1,lastCash=-1;
  const choose=(index:number)=>{d.guide=index;rendered=-1;save();refresh(Date.now());};
  get('dismiss-guide').onclick=()=>{d.dismissed=true;choose(d.guide);};
  get('resume-guide').onclick=()=>{get('controls').hidden=true;d.dismissed=false;choose(d.guide);};
  get('next-task').onclick=()=>{if(d.guide===5){d.dismissed=true;choose(0);}else choose(d.guide+1);};
  get('find-task').onclick=()=>{if(!d.guide)choose(1);go(['water','water','food','litter','bin','counter'][d.guide]!);};
  if(walk){
    get('wallet').insertAdjacentHTML('beforeend','<button class="perk-row" id="go-walk">Harness walk <span>C$'+rules.perks.harness.cost+'</span></button>');
    get('go-walk').onclick=()=>go('harness');
  }
  get('open-perks').onclick=()=>go('perks');
  for(const id of [...jobs,'bin'])get('find-'+id).onclick=()=>go(id);
  get('stop-activity').onclick=stop;
  function refresh(now:number){
    if(rendered!==d.guide){
      rendered=d.guide;
      card.hidden=d.dismissed;get('wallet').hidden=!d.dismissed;
      const [title,copy]=lessons[d.guide]!;
      get('lesson-index').textContent=(d.guide+1)+' / 6';
      card.querySelector('strong')!.textContent=title;get('task-copy').textContent=copy;
      get('next-task').textContent=d.guide===5?'Finish':'Next';
      get('find-task').textContent=['Find bowl','Find bowl','Find food','Find tray','Find bin','Find counter'][d.guide]!;
      progress.hidden=true;
    }
    if(d.cash!==lastCash){
      lastCash=d.cash;get('balance').textContent='C$'+d.cash;
      get('stipend').textContent='Starting stipend · C$'+rules.player.stipend;
    }
    for(const job of jobs){
      const b=get('find-'+job);b.hidden=!economy.due(job);
      if(!b.hidden)b.querySelector('span')!.textContent='C$'+rules.chores[job].pays+' · '+fmt(rules.chores[job].staffAfterSeconds-d.stations[job].age);
    }
    get('find-bin').querySelector('span')!.textContent=now>=d.nextTrash?'C$'+rules.trash.pays+' · Ready':fmt((d.nextTrash-now)/1000);
    const s=d.session;
    if(s&&s.kind!=='harness')get('activity').querySelector('span')!.textContent=titles[s.kind]+(s.seat?'':' · '+fmt(s.remaining));
  }
  function activity(text='',button=''){
    get('activity').hidden=!text;get('stop-activity').textContent=button;get('activity').querySelector('span')!.textContent=text;
    document.body.classList.toggle('in-activity',!!text);
    get('controls').hidden=true;
  }
  function panel(title:string,content:string,onclose:()=>void){
    dialog.innerHTML='<button class="close icon-button" aria-label="Close">×</button><div class="eyebrow">TUXEDO CAFÉ &nbsp; · &nbsp; C$'+d.cash+'</div><h2>'+title+'</h2>'+content;
    dialog.setAttribute('aria-label',title);dialog.querySelector('button')!.onclick=()=>dialog.close();
    dialog.onclose=onclose;
    if(!dialog.open)dialog.showModal();
  }
  return {refresh,activity,dialog,panel,
    water(value:number){
      if(d.dismissed)return;
      if(d.guide!==1)choose(1);
      progress.hidden=false;progress.value=value;
      get('task-copy').textContent=value>=1?'Fresh water! Bring the bowl back to its mat and choose Place.':'Filling the bowl · '+Math.round(value*100)+'%';
    },
    complete(job:Job){
      if(job==='water')progress.hidden=true;
      card.classList.add('complete');window.setTimeout(()=>card.classList.remove('complete'),4500);
      refresh(Date.now());
    },
    journal(onclose:()=>void){
      panel('The regulars','<div class="journal">'+cats.cats.map(cat=>{
        const bond=d.bonds[cat.id]??0;
        return '<div>'+portrait(cat)+'<strong>'+cat.name+'</strong><small>'+(bond>.65?'Close friends':bond>.4?'Feels at home':bond>.2?'Warming up':'Getting acquainted')+'</small></div>';
      }).join('')+'</div>',onclose);
      for(const cat of cats.cats){
        const entries=d.journal[cat.id];if(!entries?.length)continue;
        const heading=document.createElement('h3');heading.textContent=cat.name+' on Linden Row';
        const list=document.createElement('ul');list.className='memories';
        for(const line of entries){const li=document.createElement('li');li.textContent=line;list.append(li);}
        dialog.append(heading,list);
      }
    },
    shop(select:(kind:Perk)=>void,onclose:()=>void,walks?:()=>void){
      panel('Café Perks',perks.map(p=>`<button class="perk-row" data-perk="${p}"><strong>${titles[p]}</strong><span>C$${rules.perks[p].cost} ›</span></button>`).join('')+'<p>Reading on the sofa is free.</p><button class="icon-button" id="read">Sit &amp; read</button>',onclose);
      for(const p of perks)dialog.querySelector<HTMLButtonElement>('[data-perk='+p+']')!.onclick=()=>select(p);
      if(walks){
        dialog.querySelector('p')!.insertAdjacentHTML('beforebegin','<button class="perk-row" data-perk="harness"><strong>Harness walk</strong><span>C$'+rules.perks.harness.cost+' ›</span></button>');
        dialog.querySelector<HTMLButtonElement>('[data-perk=harness]')!.onclick=walks;
      }
      get('read').onclick=()=>{dialog.close();go('sofa');};
    },
    confirm(p:Perk,issue:string,buy:()=>void,preview:()=>void,onclose:()=>void){
      const cost=rules.perks[p].cost;
      panel(titles[p],`<p>${descriptions[p]}</p><p class="receipt">${issue||'C$'+d.cash+' − C$'+cost+' = C$'+(d.cash-cost)+' left'}</p><button class="primary" id="purchase" ${issue?'disabled':''}>${p==='catnip'?'Place bag':'Buy'} · C$${cost}</button><button class="icon-button" id="preview">Free preview</button>`,onclose);
      get('purchase').onclick=buy;
      get('preview').onclick=()=>{dialog.close();preview();};
    }};
}
