import manifest from '../../audio/sfx/cat/manifest.json' with { type: 'json' };
import cast from '../../data/cats.json' with { type: 'json' };
import type { EventBus } from '../core/events.ts';

/** Keep captions independent of decoding and volume. Gain automation isn't a new sound. */
export function mountCatCaptions(bus: EventBus, enabled: boolean): () => void {
  const display = document.querySelector<HTMLElement>('#cat-caption')!;
  const loops = new Set<string>();
  const sounds = new Map(manifest.sounds.flatMap(sound => sound.events.map(event => [event, sound] as const)));
  const names = new Map(cast.cats.map(cat => [cat.id, cat.name]));
  let timer = 0;
  const hide = (): void => { display.hidden = true; clearTimeout(timer); };
  bus.on('caption',text=>{if(!enabled)return;display.textContent=text;display.hidden=false;clearTimeout(timer);timer=window.setTimeout(hide,2200);});
  bus.on('settings', settings => { enabled = settings.captions; if (!enabled) hide(); });
  bus.on('cat:sound', ({ id, event, stop }) => {
    const sound = sounds.get(event), key = id + '/' + event;
    if (!sound) return;
    if (stop) { loops.delete(key); return; }
    if (!enabled || loops.has(key)) return;
    if (sound.loop) loops.add(key);
    const name = names.get(id) ?? id;
    display.textContent = sound.caption.startsWith(name + ' ') ? sound.caption : name + ' · ' + sound.caption;
    display.hidden = false;
    clearTimeout(timer);
    timer = window.setTimeout(hide, Math.min(3500, Math.max(2100, sound.seconds * 1000)));
  });
  return () => { hide(); loops.clear(); };
}
