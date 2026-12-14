import {createRng} from '../src/core/rng.ts';

// Original café prop foley. No recordings, sampled instruments or animal voices.
export const activityCaptions: Readonly<Record<string,string>> = {
  tap:'Water splashes into the bowl', kibble:'Kibble rattles into the dish',
  scoop:'The scoop scrapes the tray', bin:'The bin lid clicks shut',
  espresso:'The espresso machine steams', sip:'A sip of cappuccino',
  book:'The book cover settles', purchase:'Purchase chime', reward:'Chore complete',
  bell:'A little toy bell rings', catch:'The toy lands with a soft thump',
  nip:'The catnip bag rustles',
};
export const activityRate=24000;
const lengths={tap:3,kibble:2.5,scoop:.44,bin:.67,espresso:1.56,sip:.69,book:.6,purchase:.99,reward:1.32,bell:.45,catch:.49,nip:.69};
type Sound=keyof typeof lengths;
function known(key:string):key is Sound{return Object.hasOwn(lengths,key);}

/** Render once per prop. Mix small transients into the same mono voice, even for a stream of pellets. */
export function renderActivity(key:string) {
  if(!known(key))return null;
  const pcm=new Float32Array(Math.round(activityRate*lengths[key]));
  const rng=createRng('tranquility:'+key),tau=2*Math.PI;
  const voice=(at:number,duration:number,amplitude:number,attack:number,decay:number,wave:(t:number)=>number)=>{
    const start=Math.round(at*activityRate),length=Math.min(pcm.length-start,Math.round(duration*activityRate));
    for(let i=0;i<length;i++){
      const t=i/activityRate;
      const env=Math.min(1,t/attack,(length-i-1)/(activityRate*.012))*Math.exp(-t*decay);
      pcm[start+i]=pcm[start+i]!+wave(t)*amplitude*env;
    }
  };
  // Inharmonic partials of a struck shell. Keep the high partial brief.
  const strike=(at:number,hz:number,duration:number,amp:number,ratio=2.03)=>{
    voice(at,duration,amp,.002,5/duration,t=>
      Math.sin(tau*hz*t)+.32*Math.exp(-12*t)*Math.sin(tau*hz*ratio*t));
  };
  const brush=(at:number,duration:number,level:number,dark:number,attack=.012,fall=3.5)=>{
    let low=0,high=0;
    voice(at,duration,level,attack,fall/duration,t=>{
      low+=dark*(rng.next()*2-1-low);high+=dark*.18*(low-high);
      return (low-high)*(.86+.1*Math.sin(41*t)+.04*Math.sin(113*t));
    });
  };
  const rustle=(at:number,duration:number,count:number)=>{
    for(let i=0;i<count;i++)brush(at+rng.range(0,duration),rng.range(.028,.083),rng.range(.13,.29),.66,.005);
  };
  const keys=(notes:number[],separation:number)=>{
    for(const [i,n] of notes.entries()){
      const hz=440*2**((n-69)/12),at=separation*i;
      strike(at,hz,.73,.064,3.98);strike(at+.012,hz*1.003,.5,.025);
    }
  };
  switch(key){
    case 'tap':
      brush(0,2.98,.14,.46,.06,.4);
      for(let i=0;i<68;i++){
        const pitch=rng.range(400,1200)+i*4;
        voice(i*.043,.054,.037,.001,65,t=>Math.sin(tau*pitch*t*(1+7*t)));
      }
      break;
    case 'kibble':
      rustle(0,2.25,56);
      for(let i=0;i<74;i++){
        const at=.035+i*.03+rng.range(-.012,.012);
        strike(at,rng.range(410,990),.029,.078,2.7);strike(at+.011,1220,.053,.021,1.73);
      }
      break;
    case 'scoop':
      brush(0,.39,.24,.34,.042,1.4);rustle(.06,.24,9);strike(.3,302,.12,.048);
      break;
    case 'bin':
      strike(.01,155,.18,.13);brush(.08,.37,.17,.26);
      strike(.39,93,.26,.17);strike(.393,357,.15,.085);brush(.4,.11,.2,.5);
      break;
    case 'espresso':
      strike(0,188,.14,.1);brush(.06,1.34,.19,.33,.22,1.1);
      voice(.065,1.16,.036,.056,1.3,t=>Math.sin(tau*96*t)*(.8+.2*Math.cos(tau*16*t)));
      strike(1.18,1168,.32,.061,2.58);
      break;
    case 'sip':
      brush(.04,.45,.32,.21,.18,1.2);strike(.5,1401,.18,.05,2.3);
      break;
    case 'book':
      brush(.01,.41,.19,.27,.082,2);rustle(0,.29,6);strike(.35,124,.22,.12);
      break;
    case 'purchase':keys([57,64,71],.113);break;
    case 'reward':keys([53,64,69,74],.157);break;
    case 'bell':strike(0,1976,.36,.093,2.33);strike(.077,2410,.33,.052,2.47);break;
    case 'catch':brush(.02,.32,.13,.27);strike(.014,131,.2,.115);strike(.16,175,.108,.047);break;
    case 'nip':rustle(0,.53,18);brush(.09,.49,.18,.33);break;
  }
  return pcm;
}

export function createActivitySounds(context:AudioContext,output:AudioNode){
  const cache=new Map<string,AudioBuffer>(),active=new Set<AudioBufferSourceNode>();
  function stop(){
    for(const source of active){source.stop();source.disconnect();}
    active.clear();
  }
  return {
    play(cue:string){
      if(active.size>=4)return;
      let buffer=cache.get(cue);
      if(!buffer){
        const pcm=renderActivity(cue);
        if(!pcm)return;
        buffer=context.createBuffer(1,pcm.length,activityRate);
        buffer.copyToChannel(pcm,0);cache.set(cue,buffer);
      }
      const source=context.createBufferSource();source.buffer=buffer;
      source.connect(output);active.add(source);
      source.onended=()=>{active.delete(source);source.disconnect();};
      source.start();
    },
    stop,
    dispose(){stop();cache.clear();}
  };
}
