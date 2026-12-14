export const streetViews = {
  east: [-6,1.53,-6.7, 8,2.38,-12.3], west: [6,1.53,-6.65, -7,2.25,-13.4],
  cafe: [1.55,1.52,-6.65, 0,2.18,.1], shops: [4,1.62,-6.95, 2,2.45,-19],
  courtyard: [0,1.36,-1.1, .4,1.93,-9.3],
} as const;
export function streetView(view: string | null) {
  return view && Object.hasOwn(streetViews,view) ? streetViews[view as keyof typeof streetViews] : streetViews.east;
}
export function reviewHour(value:string|null) {
  const hhmm = /^(\d{1,2}):([0-5]\d)$/.exec(value??'');
  return hhmm && Number(hhmm[1])<24 ? Number(hhmm[1])+Number(hhmm[2])/60 : 12;
}

export function selector(title:string, choices:readonly string[], selected:string, change:(value:string)=>void) {
  const select=document.createElement('select');
  select.setAttribute('aria-label',title);
  for (const value of choices) select.add(new Option(value,value,false,value===selected));
  select.addEventListener('change',()=>change(select.value));
  return select;
}
