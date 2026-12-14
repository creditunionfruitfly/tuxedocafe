import lines from '../../data/maven-dialogue.json' with {type:'json'};
import { createRng } from '../core/rng.ts';

export const moods=['neutral','welcoming','cheerful','laughing','thoughtful','surprised','concerned','apologetic','focused','affectionate','wink','listening'] as const;
export function dayPart(hour:number) {
  return hour<5||hour>=22?'night':hour<12?'morning':hour<17?'day':'evening';
}

/** Session-only deck. Context is consumed once, so the same event cannot monopolise the next chat. */
export function topics(seed='maven:conversation') {
  const rng=createRng(seed), recent:typeof lines=[];
  let lastTopic='', activity='';
  return {
    remember(event:string){activity=event;},
    next(hour:number,resident?:string){
      const time=dayPart(hour);
      const eligible=lines.filter(l=>!recent.includes(l)&&l.topic!==lastTopic);
      const byTopic=(id:string)=>eligible.filter(l=>l.topic===id);
      const relevant=byTopic(activity);
      activity='';
      const subject=rng.pick([time,resident??'cafe','coffee','cleaning','street','cafe']);
      const pool=relevant.length?relevant:byTopic(subject);
      const line=rng.pick(pool.length?pool:eligible.filter(l=>['cafe','coffee','cleaning','street',time].includes(l.topic)));
      recent.push(line);
      if(recent.length>14)recent.shift();
      lastTopic=line.topic;
      return line;
    }
  };
}
