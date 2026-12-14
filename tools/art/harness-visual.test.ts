import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { Lead, SEGMENTS } from '../../art/perks/lead.ts';

test('loose lead settles on the ground, taut lead follows without changing endpoint positions',()=>{
  const cord=new Lead(), a=new Vector3(0,.3,0), b=new Vector3(1.48,.09,0);
  for(let i=0;i<120;i++) cord.update(1/30,a,b,true);
  assert.equal(cord.points.length,21);
  assert.equal(cord.tension,0);
  assert.ok(cord.points.some(v=>v.y<=.0061));
  b.set(2.3,.9,0);
  for(let i=0;i<90;i++) cord.update(1/30,a,b,true);
  assert.equal(cord.tension,1);
  assert.deepEqual(a.toArray(),[0,.3,0]);
  assert.deepEqual(b.toArray(),[2.3,.9,0]);
});

test('stationary resident, sudden turns, alternating directions and obstacle contact',()=>{
  for(const [x,z,w,d,h] of [[2.14,-2.55,.61,1.76,.89],[3,-1.5,1.17,.91,.82],[8,-7.16,.25,.25,3.58]] as const) {
    const cord=new Lead(), a=new Vector3(x-w/2-.3,.32,z), b=new Vector3();
    for(let i=0;i<1200;i++) {
      const t=i%240*2*Math.PI/240;
      b.set(x+w/2+.25,.85+Math.cos(t)*.4,z+Math.sin(t)*(d/2+.55));
      cord.update(1/30,a,b,true);
      assert.ok(cord.points[0]!.equals(a) && cord.points[SEGMENTS]!.equals(b));
      for(const p of cord.points) {
        assert.ok(p.y>=.006 && p.y<3);
        assert.ok(Math.abs(p.x-x)>=w/2 || Math.abs(p.z-z)>=d/2 || p.y>=h,JSON.stringify({p,i,x,z}));
      }
    }
  }
});
