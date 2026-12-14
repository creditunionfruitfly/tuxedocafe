import { expect, it } from 'vitest';
import { reviewHour, streetView, streetViews } from '../../src/scenes/inspection.ts';
import { signRect } from '../../art/env/sidewalk/materials.ts';

it('bounds street clock and camera inputs to the inspection controls', () => {
  expect(reviewHour('00:00')).toBe(0);
  expect(reviewHour('18:30')).toBe(18.5);
  expect(reviewHour('24:17')).toBe(12);
  expect(streetView('constructor')).toBe(streetViews.east);
  expect(streetView('cafe')).toBe(streetViews.cafe);
});
it('keeps all ten shop signs, hours, plaque and addresses in distinct atlas rectangles', () => {
  const plates = Array.from({length:22}, (_,i)=>signRect(i));
  for(const [i,[x,y,u,v]] of plates.entries()){
    expect(x>=0 && x<u && u<=1 && y>=0 && y<v && v<=1).toBe(true);
    for(const [a,b,c,d] of plates.slice(i+1)) expect(x>=c || y>=d || u<=a || v<=b).toBe(true);
  }
  expect(()=>signRect(22)).toThrow();
});
