import {it,expect} from 'vitest';
import {Economy,newLedger,restoreLedger} from '../../src/economy/cafe.ts';
import {cleanVisit,visitMigrations,freshVisit,type Visit} from '../../src/save/visit.ts';
import {migrateSave} from '../../src/core/storage.ts';

it('migrates the completed water lesson without retroactive pay or a second stipend',()=>{
 const visit=cleanVisit(migrateSave({schemaVersion:5,waterDone:true,settings:{timeMinutes:360}},freshVisit().schemaVersion,visitMigrations) as Visit);
 const game=new Economy(visit.ledger);
 game.begin(100);expect(game.due('food')).toBe(true);expect(game.due('water')).toBe(false);
 game.begin(900);expect(game.data.cash).toBe(10);
 expect(visit.settings.timeMinutes).toBe(360);
 game.finish('food');expect(game.due('litter')).toBe(true);
});
it('requires a full real hour, including absences, with no stacked or repeated claims',()=>{
 const game=new Economy(newLedger());game.begin(100);
 game.step(60,()=>{});expect(game.empty(100+3599999)).toBe(false);
 expect(game.fullness(100+1800000)).toBe(.5);
 expect(game.empty(100+3600000)).toBe(true);
 expect(game.empty(100+3600000)).toBe(false);
 const next=new Economy(restoreLedger(JSON.parse(JSON.stringify(game.data)),false));
 next.begin(100);expect(next.data.cash).toBe(60);expect(next.empty(10)).toBe(false);
 expect(next.empty(36000000)).toBe(true);expect(next.data.cash).toBe(110);
 expect(next.empty(36000001)).toBe(false);
});
it('pays once per due job, then alternates trays at the combined cadence',()=>{
 const game=new Economy(newLedger());game.begin(0);
 expect(game.finish('food')).toBe(false);
 for(const job of ['water','food','litter'] as const){
  expect(game.finish(job)).toBe(true);expect(game.finish(job)).toBe(false);
 }
 expect(game.data.cash).toBe(16);expect(game.data.tray).toBe(1);
 expect(game.data.guide).toBe(4);
 const staff:string[]=[];
 for(let i=0;i<360*30;i++)game.step(1/30,job=>staff.push(job));
 expect(staff).toContain('water');expect(game.data.cash).toBe(16);
});
it('staff take over at 120 seconds and an interrupted paid session never charges twice',()=>{
 const game=new Economy(newLedger());game.begin(30);
 game.step(119,()=>{});expect(game.due('water')).toBe(true);
 game.step(1,()=>{});expect(game.due('water')).toBe(false);
 expect(game.buy({kind:'feather',remaining:180},true)).toBe(false);
 expect(game.buy({kind:'laser',remaining:120},false)).toBe(false);
 expect(game.buy({kind:'coffee',remaining:180,seat:'table-2'},true)).toBe(true);
 const saved=new Economy(restoreLedger(game.data,false));saved.begin(200);
 expect(saved.data.session?.seat).toBe('table-2');
 expect(saved.buy({kind:'coffee',remaining:180},true)).toBe(false);expect(saved.data.cash).toBe(5);
});
