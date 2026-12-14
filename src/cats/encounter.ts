import { behavior } from './locations.ts';
import builds from '../../data/cat-builds.json' with { type: 'json' };
import { clear, reachable, type Waypoint } from '../scenes/navigation.ts';
import { pairOf, type Brain, type Step, type World } from './brain.ts';

const tuning = behavior.encounter;
const distance = (a: Waypoint, b: Waypoint) => Math.hypot(a.x - b.x, a.z - b.z);
const point = ({x,z}: Waypoint) => ({x,z});
const raised = ['cat.layer.tail_up', 'cat.layer.ears_forward'];
const warning = ['cat.layer.ears_back', 'cat.layer.tail_lash'];
const blink = ['cat.social.slow_blink'];
const face = (yaw: number): Step => ({kind:'face', yaw});
const walk = (to: Waypoint, clip?: string, speed?: number): Step =>
  ({kind:'go', to, gait:'walk', speed, clip: clip && 'cat.social.' + clip, layers:raised});
const gesture = (clip: string, layers = raised, pulse?: string[]): Extract<Step,{kind:'clip'}> =>
  ({kind:'clip', clip:'cat.social.' + clip, layers, pulse});
const exchange = (clip: string, pulse?: string[]): Step =>
  ({...gesture(clip, raised, pulse), satisfy:{social:.07}});
const urgent = (cat: Brain) => Math.max(cat.needs.thirst, cat.needs.hunger, cat.needs.litter, cat.needs.energy) >= tuning.urgent;
const disturbed = (cat: Brain, world: World) => urgent(cat) || cat.meter >= .6 || cat.engaged ||
  (world.player && distance(cat.mover, world.player) < tuning.playerBuffer);

export type EncounterKind = 'greeting' | 'nose' | 'rub' | 'groom' | 'nap' | 'play' | 'decline' | 'tense';
type Phase = 'invite' | 'approach' | 'reply' | 'contact' | 'release';
type Beat = {phase: Phase; left: Step[]; right: Step[]};
interface Meeting {
  a: Brain; b: Brain; kind: EncounterKind; phase: Phase; elapsed: number;
  spots: Waypoint[]; queue: Beat[];
}

function willing(cat: Brain, friend: boolean, recent: boolean) {
  const chance = .19 + .38 * cat.traits.sociability + .37 * cat.needs.social +
    .2 * Number(friend) - .22 * cat.needs.energy - .22 * Number(recent);
  return cat.rng.next() < Math.min(.98, chance);
}

/** Both participants contribute to utility. Friend-only actions never enter a neutral pair's draw. */
function choose(a: Brain, b: Brain, recent: boolean): EncounterKind {
  const relation = pairOf(a.id, b.id), friend = relation === 'friendly';
  if (relation === 'tense') return 'tense';
  if (!willing(a, friend, recent) || !willing(b, friend, recent)) return 'decline';
  const weight = (cat: Brain) => cat.needs.play * cat.traits.playfulness * (1 - cat.needs.energy);
  const choices: [EncounterKind, number][] = [
    ['greeting', .15], ['nose', .25], ['play', Math.min(weight(a), weight(b)) * 3],
  ];
  if (friend) choices.push(['rub', .3], ['groom', (a.needs.grooming + b.needs.grooming) * .6],
    ['nap', Math.min(a.needs.energy, b.needs.energy) ** 2 * 3]);
  let score = a.rng.next() * choices.reduce((sum, [,w]) => sum + w, 0);
  for (const [kind, w] of choices) if ((score -= w) < 0) return kind;
  return 'greeting';
}

// Adult rest muzzle is 254 mm from pivot. The kitten's shorter spine and extended head
// have already been applied when the pose solver samples the final animated landmark.
export const muzzle = (cat: Brain) => cat.scale * (cat.id === 'clementine' ? .244 : .254);
const shoulder = (cat: Brain) => .071 * cat.scale * (cat.id === 'waffles' ? builds.builds.chunky.groups.spine.girth : 1);

function plan(a: Brain, b: Brain, kind: EncounterKind, world: World, others: readonly Meeting[]): Meeting | null {
  const ca = a.mover, cb = b.mover, d = distance(ca, cb);
  if (d < ca.radius + cb.radius || !clear(ca, cb)) return null;
  const yaw = Math.atan2(cb.x - ca.x, cb.z - ca.z), dx = Math.sin(yaw), dz = Math.cos(yaw);
  const at = (fwd: number, side = 0) => ({
    x: (ca.x + cb.x) / 2 + dx * fwd + dz * side, z: (ca.z + cb.z) / 2 + dz * fwd - dx * side,
  });
  const startA = point(ca), startB = point(cb), spots = [startA, startB];
  const safe = (p: Waypoint) => ca.canPass(p,p) && cb.canPass(p,p) && reachable(p.x,p.z) && distance(p, tuning.door) > .8 &&
    distance(p,behavior.spots.food) > 1.1 && distance(p,behavior.spots.water) > 1.1 &&
    behavior.litter.every(box => distance(p,box.from) > .65) && behavior.perches.every(perch => distance(p,perch.from) > .48) &&
    world.cats.every(cat => cat === a || cat === b || distance(p,cat.mover) > cat.mover.radius + .24) &&
    others.every(other => other.spots.every(q => distance(p,q) > .48));
  if (!spots.every(safe)) return null;

  const queue: Beat[] = [];
  const beat = (phase: Phase, left: Step[], right: Step[]) => queue.push({phase,left,right});
  const side = a.rng.next() < .5 ? -1 : 1;
  const arc = side > 0 ? 'approach_arc_l' : 'approach_arc_r';
  const span = muzzle(a) + muzzle(b);
  const close = kind === 'nose' || kind === 'groom';
  // Leave a breathing gap between raised muzzles. Licking uses the shorter
  // projection of the lowered head, especially when an adult bends to a kitten.
  const reach = span + (kind === 'nose' ? .023 : -.006) - Math.abs(a.scale - b.scale) * .07;
  const half = close ? reach / 2 : kind === 'nap' ? .24 : kind === 'rub' ? .45 : Math.max(.37,d / 2);
  const lane = kind === 'rub' ? (shoulder(a) + shoulder(b) + .005) * side / 2 : 0;
  const pa = at(-half,lane), pb = at(half,-lane);
  if (kind === 'decline' || kind === 'tense') {
    const reaction: Step[] = [{kind:'clip',clip:'cat.react.hiss',layers:warning}];
    if (a.traits.boldness > .6 && d < span + .18) reaction.push({kind:'clip',clip:'cat.react.swat',layers:warning});
    beat('invite', [face(yaw)], [face(yaw + Math.PI)]);
    beat('reply', kind === 'tense' ? reaction : [gesture('avert_gaze',[])], [gesture('avert_gaze',[])]);
  } else {
    spots.push(pa,pb);
    const approach = (start: Waypoint, end: Waypoint, heading: number, sign: number): Step[] => {
      const steps: Step[] = [];
      if (distance(start,end) > .19) {
        const bend = at(sign * (d / 2 + half) / 2, -sign * side * .10);
        spots.push(bend);
        steps.push(walk(bend,arc));
      }
      if (distance(start,end) > .002) steps.push(walk(end,arc));
      steps.push(face(heading));
      return steps;
    };
    beat('invite', [face(yaw),gesture('tail_up_greeting',raised,blink)],
      [face(yaw + Math.PI),gesture('tail_up_greeting',raised,blink)]);
    beat('approach', approach(startA,pa,yaw,-1), approach(startB,pb,yaw + Math.PI,1));
    if (kind === 'nose') beat('contact',[exchange('nose_offer')],[exchange('nose_receive')]);
    if (kind === 'greeting') beat('reply',[exchange('tail_up_greeting',blink)],[exchange('tail_up_greeting',blink)]);
    if (kind === 'nap') {
      const settle = (): Step[] => [face(yaw + side * Math.PI / 2), {kind:'clip',clip:'cat.rest.sit_down'},
        {kind:'clip',clip:'cat.rest.sleep_curl',seconds:tuning.napSeconds,satisfy:{energy:.02,social:.01}},
        {kind:'clip',clip:'cat.rest.wake_stretch'}];
      beat('contact', settle(), settle());
    }
    if (kind === 'rub') {
      const endA = at(half,lane), endB = at(-half,-lane), pass = side > 0 ? 'cheek_pass_r' : 'cheek_pass_l';
      spots.push(endA,endB,at(0));
      beat('contact',[walk(endA,pass,.5625)],[walk(endB,pass,.5625)]);
    }
    if (kind === 'groom') {
      beat('reply',[gesture('groom_offer')],[gesture('groom_accept',[],blink)]);
      for (let i = a.rng.int(1,3); i > 0; i--) {
        const lick: Step = {kind:'clip',clip:'cat.social.groom_lick',satisfy:{social:.06,grooming:.06}};
        const accept = gesture('groom_accept', ['cat.layer.purr_breath']);
        beat('contact', [i % 2 ? lick : accept], [i % 2 ? accept : lick]);
      }
    }
    if (kind === 'play') {
      beat('reply',[gesture('play_crouch')],[gesture('play_reply')]);
      const leadA = at(.65 - half), leadB = at(.65 + half);
      spots.push(leadA, leadB);
      const run = (to: Waypoint): Step => ({kind:'go',to,gait:'trot',speed:1.2,layers:raised,satisfy:{play:.15}});
      beat('contact',[face(yaw)],[face(yaw)]);
      beat('contact',[run(leadA)],[run(leadB)]);
      beat('contact',[face(yaw + Math.PI)],[face(yaw + Math.PI)]);
      beat('contact',[run(pa)],[run(pb)]);
      beat('contact',[face(yaw),{kind:'clip',clip:'cat.play.bat_left'}],[{kind:'clip',clip:'cat.play.bat_right'}]);
      beat('release',[gesture('play_break')],[gesture('play_break')]);
    }
  }
  if (!spots.every(safe)) return null;

  // Clear each complete segment, including the two independently usable escape lanes.
  const exit = (from: Waypoint, sign: number) => {
    for (const turn of [0, .8, -.8, 1.4, -1.4]) {
      const to = {x:from.x + sign * Math.sin(yaw + turn) * .48, z:from.z + sign * Math.cos(yaw + turn) * .48};
      if (safe(to) && clear(from,to)) return to;
    }
  };
  const stay = kind === 'decline' || kind === 'tense', reverse = kind === 'rub';
  const ea = exit(stay ? startA : reverse ? at(half,lane) : pa, reverse ? 1 : -1);
  const eb = exit(stay ? startB : reverse ? at(-half,-lane) : pb, reverse ? -1 : 1);
  if (!ea || !eb || distance(ea,eb) < .5) return null;
  spots.push(ea,eb);
  beat('release',[walk(ea,'yield_sideways')],[walk(eb,'yield_sideways')]);
  const reserve = (from: Waypoint, to: Waypoint) => {
    if (!clear(from,to)) return false;
    const steps = Math.ceil(distance(from,to) / .28);
    for (let i = 1; i < steps; i++) {
      const p = {x:from.x + (to.x-from.x)*i/steps, z:from.z + (to.z-from.z)*i/steps};
      if (!safe(p)) return false;
      spots.push(p);
    }
    return true;
  };
  let posA = startA, posB = startB;
  for (const {left,right} of queue) {
    for (const s of left) if (s.kind === 'go') { if (!reserve(posA,s.to)) return null; posA = s.to; }
    for (const s of right) if (s.kind === 'go') { if (!reserve(posB,s.to)) return null; posB = s.to; }
  }
  return {a,b,kind,phase:'invite',queue,elapsed:0,spots};
}

/** One coordinator per visit, called once before the brains advance on each fixed tick.
 * A phase is a barrier. Early arrivals wait for the other cat without claiming contact. */
export class Encounters {
  readonly meetings: Meeting[] = [];
  readonly #recent = new Map<string,number>();
  summary = '';
  #report() {
    this.summary = this.meetings.map(m => [m.a.id,m.b.id,m.kind,m.phase].join(':')).join(',');
  }
  #seconds = 0; #next = 0;
  #reservations(world: World) {
    for (const cat of world.cats) cat.mover.reserved = this.meetings.flatMap(m => m.a === cat || m.b === cat ? [] : m.spots);
  }
  #advance(m: Meeting): boolean {
    const beat = m.queue.shift();
    if (!beat) return false;
    m.elapsed = 0; m.phase = beat.phase; this.#report();
    const {a,b} = m;
    if (m.kind === 'rub' && beat.phase === 'contact') {
      a.mover.passing = b.mover; b.mover.passing = a.mover;
      a.mover.shoulder = shoulder(a); b.mover.shoulder = shoulder(b);
    }
    a.interrupt(beat.left,'socialize'); b.interrupt(beat.right,'socialize');
    a.partner = b; b.partner = a;
    return true;
  }
  step(dt: number, world: World): void {
    this.#seconds += dt;
    for (const cat of world.cats) {
      const m = cat.mover, peer = m.passing;
      if (peer && distance(m,peer) >= m.radius + peer.radius && (!cat.partner || cat.action?.startsWith('cat.social.cheek_pass') && cat.planDone)) {
        peer.passing = m.passing = null;
      }
    }
    for (let i = this.meetings.length - 1; i >= 0; i--) {
      const m = this.meetings[i]!, {a,b} = m;
      m.elapsed += dt;
      const asleep = m.kind === 'nap' && (a.blink.sleeping || b.blink.sleeping);
      const interrupted = a.partner !== b || b.partner !== a || !world.cats.includes(a) || !world.cats.includes(b) ||
        (!asleep && (disturbed(a,world) || disturbed(b,world) || m.elapsed > tuning.approachLimit + (m.kind === 'nap' ? tuning.napSeconds + 4 : 0) ||
          world.cats.some(c => c !== a && c !== b && m.spots.some(p => distance(c.mover,p) < c.mover.radius + .21))));
      if (!interrupted) {
        if (!a.planDone || !b.planDone) continue;
        const withdrawing = m.phase === 'contact' && m.queue[0]?.phase === 'contact' &&
          (a.rng.next() > .94 + .05 * a.traits.sociability || b.rng.next() > .94 + .05 * b.traits.sociability);
        if (!withdrawing && this.#advance(m)) continue;
      }
      for (const cat of [a,b]) {
        if (cat.partner === (cat === a ? b : a)) {
          cat.partner = null;
          if (!cat.blink.sleeping) cat.interrupt([], 'explore');
        }
        cat.socialBreak();
      }
      this.meetings.splice(i,1); this.#report(); this.#reservations(world);
    }
    if (this.#seconds < this.#next) return;
    this.#next = this.#seconds + tuning.reconsider;
    const free = (cat: Brain) => cat.available && !cat.mover.passing && !disturbed(cat,world);
    for (const a of world.cats) {
      if (!free(a)) continue;
      // Prefer a trusted neighbour to an incidental passer-by. Stable cast
      // order breaks ties, without a second draw from either cat's RNG.
      for (let pass = 0; pass < 2 && !a.partner; pass++) for (const b of world.cats) {
        if (a === b || (pairOf(a.id,b.id) === 'friendly') !== (pass === 0) || !free(b) || distance(a.mover,b.mover) > tuning.rangeSocial) continue;
        const key = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id;
        const recent = (this.#recent.get(key) ?? 0) > this.#seconds;
        const tense = pairOf(a.id,b.id) === 'tense';
        // Near encounters compete with each cat's own urge to explore and play.
        if (tense ? distance(a.mover,b.mover) > tuning.range :
          Math.max(a.score('socialize',world),b.score('socialize',world)) + (recent ? 0 : .14) < a.score('explore',world)) continue;
        const kind = choose(a,b,recent);
        const meeting = plan(a,b,kind,world,this.meetings) ??
          (!tense && kind !== 'decline' ? plan(a,b,'greeting',world,this.meetings) : null);
        if (!meeting) continue;
        this.#recent.set(key,this.#seconds + tuning.recent);
        this.meetings.push(meeting); this.#advance(meeting); this.#reservations(world);
        break;
      }
    }
  }
}
