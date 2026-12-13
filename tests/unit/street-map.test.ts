import { expect, it } from 'vitest';
import { Player } from '../../src/scenes/player.ts';
import { streetMap, streetRoute, streetWalkable } from '../../src/scenes/street-map.ts';
import layout from '../../data/downtown.json' with { type: 'json' };

it('can visit both ends and return to the door without passing through street furniture', () => {
  const player=new Player();
  player.relocate(streetMap);
  for(const [x,z] of [[19,-6],[-19,-6],[0,-1.2]] as const) {
    expect(player.walkTo(x,z)).toBe(true);
    for(let i=0;i<1250 && player.target;i++){
      player.step(1/30,0,0);
      expect(streetWalkable(player.x,player.z,.229)).toBe(true);
    }
    expect(Math.hypot(player.x-x,player.z-z)).toBeLessThan(.2);
  }
  player.relocate();
  expect(player.z).toBe(2.2);
  expect(player.target).toBeNull();
});
it('rejects traffic, walls, corners, shop interiors and furniture as destinations',()=>{
  for(const [x,z] of [[0,-8],[5,-2],[0,.01],[20,-6],...layout.benches,...layout.planters]){
    expect(streetRoute({x:0,z:-1},{x:x!,z:z!})).toEqual([]);
  }
  const p={x:0,z:-1};
  for(let i=0;i<400;i++)streetMap.slide(p,0,-.05);
  expect(p.z).toBeCloseTo(-7.37);
});
