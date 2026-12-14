import {expect,it} from 'vitest';
import {freshVisit,cleanVisit,visitMigrations,type Visit} from '../../src/save/visit.ts';
import {migrateSave} from '../../src/core/storage.ts';
import {Economy,restoreLedger,type Outing} from '../../src/economy/cafe.ts';
import {Player} from '../../src/scenes/player.ts';
import {streetMap} from '../../src/scenes/street-map.ts';
import tuning from '../../data/harness.json' with {type:'json'};

it('upgrades an indoor visit with its work, bonds, preferences and active toy intact',()=>{
  const v=freshVisit();
  v.profile={name:'Kit',pronouns:'',skin:'#ae7755',sleeve:'#466f20'};
  v.settings.leftHanded=true;
  const d=v.ledger;d.credited=true;d.cash=65;d.bonds.biscuit=.75;
  d.session={kind:'feather',remaining:37};d.stations.water.age=30;
  const old=JSON.parse(JSON.stringify(v));old.schemaVersion=6;delete old.ledger.journal;
  expect(cleanVisit(migrateSave(old,7,visitMigrations) as Visit)).toEqual(v);
});
it('charges once, continues indoor deadlines and restores a non-timed walk without a second debit',()=>{
  const d=freshVisit().ledger,game=new Economy(d);
  game.begin(1);
  const session:Outing={kind:'harness',resident:'juniper',paid:true,discoveries:[]};
  expect(game.buy(session,true)).toBe(false);
  d.cash=40;
  expect(game.buy(session,false)).toBe(false);
  expect(game.buy({...session,resident:'pixel'},true)).toBe(false);
  expect(game.buy(session,true)).toBe(true);
  expect(game.buy(session,true)).toBe(false);
  const completed:string[]=[];
  for(let i=0;i<4000;i++)game.step(1/30,job=>completed.push(job));
  expect(completed).toContain('water');
  session.discoveries.push('Watched a moth.');
  d.journal.juniper=['Watched a moth.'];
  const next=new Economy(restoreLedger(JSON.parse(JSON.stringify(d)),false));
  next.begin(500);expect(next.buy(session,true)).toBe(false);
  expect(next.data).toMatchObject({session,cash:20,journal:d.journal});
  next.data.session=null;
  expect(next.buy({...session,discoveries:[]},true)).toBe(true);
  expect(next.data.cash).toBe(0);
  expect(restoreLedger({...d,session:{...session,resident:'duchess'}},false).session).toBeNull();
  expect(restoreLedger(JSON.parse(JSON.stringify({...d,session:{...session,paid:false}})),false).session).toBeNull();
});
it('keeps a stationary companion still and refuses shortcuts and outward drift',()=>{
  const player=new Player(),cat=Object.freeze({x:0,z:-2.55});
  player.relocate(streetMap);player.companion=cat;
  expect(player.jumpTo(0,-3)).toBe(false);
  for(let i=0;i<1200;i++){
    player.turn(.035,0);
    player.step(1/30,i%90<30?1:-1,i%60<30?1:-1);
    expect(Math.hypot(player.x-cat.x,player.z-cat.z)).toBeLessThanOrEqual(tuning.maxLength);
  }
});
