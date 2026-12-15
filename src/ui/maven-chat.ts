import { assetUrl } from '../core/assets.ts';
import { moods, topics } from './maven-topics.ts';
import { perks, type Rental, type Perk } from '../economy/cafe.ts';
import prices from '../../data/economy.json' with {type:'json'};
import { titles } from './cafe-hud.ts';
import './maven-chat.css';

export function portrait(element:HTMLElement,mood:string) {
  const n=Math.max(0,moods.findIndex(m=>m===mood));
  element.style.backgroundImage='url("'+assetUrl('art/maven-ui/expressions.webp')+'")';
  element.style.backgroundPosition=(n%4)*100/3+'% '+Math.floor(n/4)*50+'%';
  element.setAttribute('aria-label','Maven, '+mood);
  element.dataset.mood=mood;
}

interface Host {
  sync():void; end():void; react(mood:string,gesture:string):void;
  walks:boolean;
  order(kind:Rental):{panel:HTMLDialogElement;issue:string};
  context():[number,string?]; cash():number;
}

export function mavenChat(host:Host) {
  const panel=document.createElement('dialog'),deck=topics();
  panel.className='maven-chat';
  panel.setAttribute('aria-labelledby','maven-name');
  panel.innerHTML='<div class="maven-face" role="img"></div><section><strong id="maven-name">Maven</strong><p aria-live="polite"></p><nav></nav></section>';
  document.body.append(panel);
  const face=panel.querySelector<HTMLElement>('.maven-face')!,line=panel.querySelector('p')!,choices=panel.querySelector('nav')!;
  const receipt=document.createElement('aside');
  receipt.setAttribute('role','status');receipt.className='maven-receipt';receipt.hidden=true;
  receipt.innerHTML='<div class="maven-face" role="img"></div><span></span>';document.body.append(receipt);
  let timer=0,confirming=false;
  const exit=()=>{panel.close();host.end();host.sync();};
  panel.oncancel=e=>{e.preventDefault();exit();};
  function show(mood:string,text:string,gesture='explain'){
    portrait(face,mood);
    host.react(mood,gesture);
    line.textContent=text;
    choices.replaceChildren();
    if(!panel.open)panel.showModal();
    host.sync();
  }
  function button(label:string,action:()=>void){
    const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action;
    choices.append(b);
    if(choices.children.length===1)b.focus({preventScroll:true});
    return b;
  }
  function talk(){
    const l=deck.next(...host.context());
    show(l.mood,l.line,l.mood==='laughing'?'laugh':l.mood==='thoughtful'?'think':'greet');
    button(l.choice,()=>{
      show('cheerful',l.reply,'nod');
      button('Tell me more',talk);button('Buy a perk',buy);button('See you!',exit);
    });
    button('Another story',talk);button('See you!',exit);
  }
  function buy(){
    show('welcoming','What can I get you? You have C$'+host.cash()+'.','listen');
    const menu:readonly Rental[]=host.walks?[...perks,'harness']:perks;
    for(const p of menu)button(titles[p]+' · C$'+prices.perks[p].cost,()=>{
      panel.close();confirming=true;
      const {panel:shop,issue}=host.order(p);
      const mood=!issue?'focused':host.cash()<prices.perks[p].cost?'concerned':'apologetic';
      const note=document.createElement('div');note.className='maven-note';
      const picture=document.createElement('div');picture.className='maven-face';picture.setAttribute('role','img');portrait(picture,mood);
      note.append(picture,issue?(mood==='concerned'?'A full bin earns you C$'+prices.trash.pays+'. It fills once an hour.':'Let’s give the cats a little time.'):p==='harness'?'Let them sniff the vest first. I’ll help with the straps.':'Shall I get that ready?');
      shop.querySelector('h2')!.after(note);
      host.react(mood,'listen');
      shop.addEventListener('close',()=>{note.remove();confirming=false;host.end();host.sync();},{once:true});
    }).dataset.perk=p;
    button('Leave',exit);
  }
  return {
    get open(){return panel.open||confirming;},
    remember:deck.remember,
    begin(action:string){
      if(!document.fonts.check('800 20px "Nunito Maven"')||![...document.fonts].some(f=>f.family==='Nunito Maven')){
        const font=new FontFace('Nunito Maven','url("'+assetUrl('art/maven-ui/nunito.woff2')+'")',{weight:'800'});
        document.fonts.add(font);void font.load().catch(()=>{});
      }
      if(action==='Buy a perk')buy();else talk();
    },
    purchased(p:Perk){
      portrait(receipt.querySelector('.maven-face')!,'cheerful');
      receipt.querySelector('span')!.textContent={
        coffee:'Here’s your cappuccino. Enjoy!',catnip:'That’s a good spot for the catnip.',
        laser:'Have fun! Finish with a catch.',feather:'One feather wand, coming right up!'
      }[p]+' · C$'+host.cash()+' left';
      host.react('cheerful','smile');
      receipt.hidden=false;
      clearTimeout(timer);timer=window.setTimeout(()=>{receipt.hidden=true;},3000);
    },
    dispose(){clearTimeout(timer);panel.remove();receipt.remove();}
  };
}
