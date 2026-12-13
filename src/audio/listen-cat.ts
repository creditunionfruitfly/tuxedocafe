import manifest from '../../audio/sfx/cat/manifest.json' with { type: 'json' };
import { parseTier, TIER_CONFIG } from '../core/tiers.ts';
import { siteUrl } from '../core/assets.ts';
import { AudioMixer } from './mixer.ts';
import { CatPlayer } from './cat-player.ts';
import '../ui/listen-cat.css';

const sounds = manifest.sounds;
const takes = sounds.flatMap(sound => Array.from({ length: sound.takes }, (_, i) => ({ sound, take: i + 1 })));
const two = (n: number): string => String(n).padStart(2, '0');
const speaker = 'preview';

/** Isolated audition route. No scene, saves, or AudioContext until the first play gesture. */
export function mountCatListen(): void {
  const tier = parseTier(new URLSearchParams(location.search).get('tier'));
  const desktop = tier ? TIER_CONFIG[tier].desktop : !matchMedia('(pointer: coarse)').matches;
  document.title = 'Cat sounds · Tuxedo Cafe';
  document.body.dataset.phase = 'listen';
  const root = document.createElement('main');
  root.id = 'listen-cat';
  document.body.replaceChildren(root);
  root.innerHTML = `
    <header><a href="${siteUrl('')}"><span class="catmark" aria-hidden="true">◕</span>TUXEDO CAFE</a>
    <span>${sounds.length} sounds · ${takes.length} takes</span></header>
    <h1>Cat sounds</h1>
    <p>Choose a take or play the whole set. Each loop plays through its seam once.</p>
    <section class="glass" aria-label="Audition controls">
      <div class="transport">
        <button id="sequence">Play all</button>
        <button id="stop" disabled>Stop</button>
        <div role="status" aria-live="polite">Ready to listen</div>
      </div>
      <div class="position">
        <fieldset><legend>Position</legend><div>${['Left','Center','Right'].map((label, i) =>
          `<label><input type="radio" name="side" value="${i - 1}" ${i === 1 ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>
        <fieldset><legend>Distance</legend><div>
          <label><input type="radio" name="distance" value="1" checked><span>Near</span></label>
          <label><input type="radio" name="distance" value="5"><span>Far</span></label>
        </div></fieldset>
        <label>Codec<select><option value="">Automatic</option><option value="webm">Opus</option><option value="m4a">AAC</option></select></label>
        <small>${desktop ? 'HRTF' : 'Equal power'}<br><span id="codec">Unopened</span></small>
      </div>
    </section>
    <div class="catalog"></div>`;
  const catalog = root.querySelector<HTMLElement>('.catalog')!;
  for (const [label, group] of [['Everyday sounds', sounds.filter(s => s.requiredBy === 'M2')],
    ['Play and personal voices', sounds.filter(s => s.requiredBy === 'M5')]] as const) {
    const title = document.createElement('h2');
    title.textContent = label;
    catalog.append(title);
    for (const sound of group) {
      const row = document.createElement('article');
      row.innerHTML = `<span class="ordinal">${two(sounds.indexOf(sound) + 1)}</span>
        <div><strong>${sound.caption}</strong><small>${sound.seconds} s${sound.loop ? ' · Loop' : ''}</small></div>`;
      for (let i = 1; i <= sound.takes; i++) {
        const button = document.createElement('button');
        button.textContent = two(i);
        button.title = sound.stem + '_' + two(i);
        button.setAttribute('aria-label', `Play ${sound.caption}, take ${i}`);
        const index = takes.findIndex(t => t.sound === sound && t.take === i);
        button.dataset.take = String(index);
        button.onclick = () => void play(index, false);
        row.append(button);
      }
      catalog.append(row);
    }
  }
  const buttons = [...catalog.querySelectorAll('button')];
  const sequence = root.querySelector<HTMLButtonElement>('#sequence')!;
  const stop = root.querySelector<HTMLButtonElement>('#stop')!;
  const status = root.querySelector<HTMLElement>('[role=status]')!;
  const codec = root.querySelector('select')!, output = root.querySelector('#codec')!;
  const mixer = new AudioMixer(1);
  let player: CatPlayer | undefined, revision = 0;
  function position(): void {
    const selected = (name: string): number => Number(root.querySelector<HTMLInputElement>(`[name="${name}"]:checked`)!.value);
    const angle = selected('side') * Math.PI / 3, distance = selected('distance');
    player?.position(speaker, Math.sin(angle) * distance, 0, -Math.cos(angle) * distance);
  }
  function finish(message: string): void {
    revision++;
    player?.stopAll();
    catalog.querySelector('[aria-current]')?.removeAttribute('aria-current');
    stop.disabled = true;
    status.textContent = message;
  }
  async function play(index: number, all: boolean): Promise<void> {
    finish('Opening audio…');
    const run = revision;
    stop.disabled = false;
    try {
      const choice = codec.value === 'm4a' || codec.value === 'webm' ? codec.value : undefined;
      player ??= new CatPlayer(mixer, desktop, 1, choice);
      position();
      const current = player;
      await mixer.context.resume();
      const format = await current.codec;
      if (run !== revision) return;
      output.textContent = format === 'webm' ? 'Opus' : 'AAC';
      let failures = 0;
      for (let i = index; i < (all ? takes.length : index + 1); i++) {
        if (run !== revision) return;
        const { sound, take } = takes[i]!, button = buttons.find(b => b.dataset.take === String(i))!;
        const name = sound.caption + ' · Take ' + take;
        const prefix = all ? `${i + 1}/${takes.length} · ` : '';
        status.textContent = 'Loading ' + name;
        button.setAttribute('aria-current', 'true');
        const source = await current.play({ id: speaker, event: sound.events[0]!, gain: 1, stop: false }, take);
        if (run !== revision) return;
        button.classList.toggle('unavailable', !source);
        if (!source) {
          failures++;
          if (!all) return finish(name + ' unavailable');
        } else {
          status.textContent = prefix + name;
          if (source.loop) source.stop(mixer.context.currentTime + source.loopEnd - source.loopStart + .8);
          await new Promise<void>(resolve => source.addEventListener('ended', () => resolve(), { once: true }));
        }
        if (run !== revision) return;
        button.removeAttribute('aria-current');
      }
      finish(all ? `${takes.length - failures} of ${takes.length} played${failures ? ' · ' + failures + ' unavailable' : ''}` : 'Ready to listen');
    } catch { if (run === revision) finish('Audio unavailable. Try another codec.'); }
  }
  root.querySelectorAll('input').forEach(input => { input.onchange = position; });
  sequence.onclick = () => void play(0, true);
  stop.onclick = () => finish('Stopped');
  codec.onchange = () => {
    finish('Ready to listen');
    player = undefined;
    output.textContent = 'Unopened';
    for (const button of buttons) button.classList.remove('unavailable');
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish('Stopped'); });
  document.body.dataset.ready = 'true';
}
