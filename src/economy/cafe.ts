import rules from '../../data/economy.json' with { type:'json' };
import tuning from '../../data/harness.json' with { type:'json' };
import chores from '../../data/chores.json' with { type:'json' };
import { createRng } from '../core/rng.ts';
import type { Seat } from '../scenes/seated.ts';

export const jobs = ['water','food','litter'] as const;
export const perks = ['coffee','catnip','laser','feather'] as const;
export type Job = typeof jobs[number];
export type Perk = typeof perks[number];
export type { Seat };
export type Rental = Perk|'harness';
export type Outing = {kind:'harness';resident:string;paid:true;discoveries:string[];seat?:never};
export type Session = Outing | {kind:Perk|'reading';remaining:number;seat?:Seat;placement?:{x:number;z:number}};
const walker=(id:string)=>typeof id==='string'&&Object.hasOwn(tuning.walkers,id);
const entries=(v:unknown)=>Array.isArray(v)?[...new Set(v.filter((s):s is string=>typeof s==='string'&&s.length>0&&s.length<200))].slice(0,24):[];
interface Station { age:number; cycle:number; interval:number }
export interface Ledger {
  cash:number; credited:boolean; nextTrash:number; guide:number; dismissed:boolean;
  stations:Record<Job,Station>; tray:0|1; filled:number;
  session:Session|null; journal:Record<string,string[]>; bonds:Record<string,number>; immune:string[]; activeNip:string[];
}
const station = (interval:number):Station => ({age:-interval,interval,cycle:0});
export function newLedger(waterDone=false):Ledger {
  return {cash:0,credited:false,nextTrash:0,guide:waterDone?2:0,dismissed:false,
    stations:{water:{...station(waterDone?rules.chores.water.meanIntervalSeconds:0),cycle:waterDone?1:0},
      food:station(waterDone?0:rules.chores.food.meanIntervalSeconds),litter:station(rules.chores.litter.meanIntervalSeconds)},
    tray:0,filled:0,session:null,journal:{},bonds:{},immune:[],activeNip:[]};
}
const finite=(n:number,min:number,max:number)=>Number.isFinite(n)&&n>=min&&n<=max;
const names=(v:string[])=>Array.isArray(v)?v.filter(x=>typeof x==='string').slice(0,8):[];
export function restoreLedger(v:Ledger|undefined,waterDone:boolean):Ledger {
  const data=newLedger(waterDone);
  if(!v)return data;
  data.credited=v.credited===true;
  if(data.credited&&Number.isSafeInteger(v.cash)&&v.cash>=0)data.cash=v.cash;
  if(Number.isSafeInteger(v.nextTrash)&&v.nextTrash>0)data.nextTrash=v.nextTrash;
  if(Number.isInteger(v.guide)&&finite(v.guide,0,5))data.guide=v.guide;
  data.dismissed=v.dismissed===true;
  data.tray=v.tray===1?1:0;
  for(const job of jobs){
    const s=v.stations?.[job];
    if(s&&finite(s.interval,0,3600)&&finite(s.age,-s.interval,rules.chores[job].staffAfterSeconds)&&Number.isSafeInteger(s.cycle)&&s.cycle>=0)
      data.stations[job]={interval:s.interval,age:s.age,cycle:s.cycle};
  }
  if(data.stations.water.age>=0&&finite(v.filled,0,1))data.filled=v.filled;
  for(const [id,value] of Object.entries(v.bonds??{}))if(finite(value,0,1))data.bonds[id]=value;
  data.immune=names(v.immune);
  for(const [id,list] of Object.entries(v.journal??{}))if(walker(id))data.journal[id]=entries(list);
  const s=v.session;
  if(s?.kind==='harness'){
    if(s.paid===true&&data.credited&&walker(s.resident))
      data.session={kind:'harness',resident:s.resident,paid:true,discoveries:entries(s.discoveries)};
  }else if(s?.kind==='reading')data.session={kind:'reading',seat:'sofa',remaining:0};
  else if(s&&perks.includes(s.kind)&&finite(s.remaining,0,rules.perks[s.kind].durationSeconds)){
    data.session={kind:s.kind,remaining:s.remaining};
    if(s.kind==='coffee')data.session.seat=s.seat==='table-2'?s.seat:'table-1';
    if(s.kind==='catnip'){
      data.activeNip=names(v.activeNip);
      if(s.placement&&finite(s.placement.x,-5,5)&&finite(s.placement.z,-5,3))data.session.placement={x:s.placement.x,z:s.placement.z};
    }
  }
  return data;
}
/** Only the trash clock consumes a device timestamp. Station ages are active seconds relative to due time. */
export class Economy {
  readonly data:Ledger;
  constructor(data:Ledger){this.data=data;}
  begin(now:number):void{
    const d=this.data;
    if(!d.credited){d.cash+=rules.player.stipend;d.credited=true;}
    if(!d.nextTrash)d.nextTrash=now+rules.trash.intervalMs;
  }
  fullness(now:number):number{return this.data.nextTrash?Math.max(0,Math.min(1,1-(this.data.nextTrash-now)/rules.trash.intervalMs)):0;}
  empty(now:number):boolean{
    if(!this.data.nextTrash||!Number.isSafeInteger(now)||now<this.data.nextTrash)return false;
    this.data.nextTrash=now+rules.trash.intervalMs;
    this.data.cash+=rules.trash.pays;
    return true;
  }
  due(job:Job):boolean{return this.data.stations[job].age>=0;}
  level(job:Job):number{
    const s=this.data.stations[job];
    const t=s.age>=0?1:1+s.age/s.interval;
    if(job==='litter')return t*(chores.stations.litter.glowAboveDirt+.001);
    return 1-t*(1-chores.stations[job].glowBelowLevel+.001);
  }
  step(dt:number,staff:(job:Job)=>void):void{
    for(const job of jobs){
      const s=this.data.stations[job];
      s.age+=dt;
      if(s.age+1e-8>=rules.chores[job].staffAfterSeconds){this.finish(job,false);staff(job);}
    }
  }
  finish(job:Job,paid=true):boolean {
    const d=this.data,s=d.stations[job];
    if(!this.due(job))return false;
    if(paid)d.cash+=rules.chores[job].pays;
    if(job==='water')d.filled=0;
    if(job==='litter')d.tray=d.tray===0?1:0;
    const mean=rules.chores[job].meanIntervalSeconds;
    const delay=createRng('chores:'+job+':'+(++s.cycle)).range(.8,1.2)*mean;
    s.interval=Math.max(1,delay-s.age);s.age=-s.interval;
    // Advance the introductory sequence only once. Reopening Help never creates work.
    if(s.cycle===1){
      let index=0;
      while(index<jobs.length&&d.stations[jobs[index]!].cycle)index++;
      if(d.guide<=index)d.guide=index+1;
      const next=jobs[index];
      if(next&&index>jobs.indexOf(job)&&!this.due(next))d.stations[next].age=0;
    }
    return true;
  }
  buy(session:Session,eligible:boolean):boolean{
    const d=this.data;
    if(d.session||!eligible||!d.credited)return false;
    if(session.kind==='harness'&&(!walker(session.resident)||!session.paid))return false;
    const cost=session.kind==='reading'?0:rules.perks[session.kind].cost;
    if(d.cash<cost)return false;
    d.cash-=cost;d.session=session;
    return true;
  }
}
