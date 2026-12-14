import type { GameEvents } from '../core/events.ts';

const names: Record<string, string> = {
  maven:'Maven', bin:'Trash can', sofa:'Sofa', counter:'Café counter', door: 'Café door', 'water-bowl': 'Water bowl', 'food-bowl': 'Food bowl', scoop: 'Scoop', tap: 'Tap',
  'litter-1': 'Litter box', 'litter-2': 'Litter box', 'table-1': 'Table', 'table-2': 'Table', floor: 'Floor',
};

/** Keep the order of the object's numbered actions. Cancel is always last. */
export function objectPie(target: string, actions: readonly string[], x: number, y: number): NonNullable<GameEvents['radial']> {
  const items = actions.map(label => ({ id: label.toLowerCase().replaceAll(' ', '-'), label }));
  items.push({ id: 'cancel', label: target==='maven'?'Leave':'Cancel' });
  return { title: names[target] ?? target, anchor: { target, x, y }, items };
}

/** A single action and Cancel fan out above the object. Longer menus encircle it. */
export function pieAngle(index: number, count: number, object: boolean): number {
  if (object && count === 2) return index === 0 ? -Math.PI / 4 : -3 * Math.PI / 4;
  return -Math.PI / 2 + index * 2 * Math.PI / count;
}
