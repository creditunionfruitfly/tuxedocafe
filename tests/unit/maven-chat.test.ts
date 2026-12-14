import {describe,expect,it} from 'vitest';
import {dayPart,moods,topics} from '../../src/ui/maven-topics.ts';
import {objectPie} from '../../src/ui/hover-menu.ts';
import {Player} from '../../src/scenes/player.ts';
import {MavenShift} from '../../src/maven/shift.ts';
import {newLedger} from '../../src/economy/cafe.ts';
import entries from '../../data/maven-dialogue.json' with {type:'json'};
import cast from '../../data/cats.json' with {type:'json'};
import layout from '../../data/cafe-layout.json' with {type:'json'};
import rules from '../../data/maven-shift.json' with {type:'json'};

describe('Maven and the patron',()=>{
  it('uses original lines with real choices, portraits and the full cast',()=>{
    expect(new Set(entries.map(l=>l.line)).size).toBeGreaterThanOrEqual(60);
    for(const l of entries){
      expect(moods).toContain(l.mood);expect(l.reply&&l.choice).toBeTruthy();
    }
    for(const c of cast.cats)expect(entries.some(l=>l.topic===c.id)).toBe(true);
    expect(objectPie('maven',['Small talk','Buy a perk'],0,0).items.map(i=>i.label)).toEqual(['Small talk','Buy a perk','Leave']);
  });
  it('remembers recent activity once, avoids repetition and observes local time',()=>{
    expect([0,6,12,17,23].map(dayPart)).toEqual(['night','morning','day','evening','night']);
    const deck=topics(),history:string[]=[];
    deck.remember('food');
    expect(deck.next(2).topic).toBe('food');
    for(let i=0;i<100;i++){
      const entry=deck.next(9,'pepper');
      expect(history.slice(-14)).not.toContain(entry.line);
      expect(['morning','cafe','cleaning','street','coffee','pepper']).toContain(entry.topic);
      history.push(entry.line);
    }
  });
  it('keeps the opening reserved and rejects a jump or a walk through Maven',()=>{
    const {counter}=layout;
    expect(rules.aisle.maxX-counter.x-counter.width/2).toBeCloseTo(.9);
    const shift=new MavenShift(newLedger(),[]),player=new Player();
    player.passage=shift.passage;
    shift.x=0;shift.z=1;
    expect(player.jumpTo(0,0)).toBe(false);
    for(let i=0;i<120;i++)player.step(1/30,0,1);
    expect(player.z).toBeGreaterThanOrEqual(1+shift.radius+.23);
  });
});
