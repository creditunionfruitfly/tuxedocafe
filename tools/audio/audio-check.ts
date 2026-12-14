// Validate original sources and the two shipped formats, even in CI with source LFS pointers.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import YAML from 'yaml';
import { activityCaptions, activityRate, renderActivity } from '../../audio/tranquility.ts';
import { captions, renderWalk, type WalkCue } from '../../audio/sfx/sidewalk/walk.ts';
import { checkSidecar } from '../provenance/sidecar.ts';
import { inspectMidi } from './midi.ts';
import { inspectSoundfont } from './soundfont.ts';
import { validateSchema } from './schema.ts';
import type { Schema } from './schema.ts';

interface Cue {
  id: string; midi: string; ppq: number; tempoBpm: number; bars: number;
  beatsPerBar: number; loopStart: number; loopEnd: number;
  voices: Record<string, number>;
  liveChanges: { channel: number }[];
}
interface CatSound {
  stem: string; sourceFormat: string; seconds: number; takes: number;
  events: string[]; caption: string; loop: boolean; loopStart: number;
  loopEnd: number | null; gainDb: number; requiredBy: string; status: string;
}
const json = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const problems: string[] = [];
function assert(condition: boolean, message: string): asserts condition { if (!condition) throw new Error(message); }
function check(label: string, run: () => void): void {
  try { run(); } catch (error) { problems.push(`${label}: ${(error as Error).message}`); }
}
const licenses = new Set(Object.keys((YAML.parse(readFileSync('tools/provenance/allowlist.yaml', 'utf8')) as { licenses: object }).licenses));
function provenance(file: string, owner = false): void {
  const text = readFileSync(`${file}.prov.yaml`, 'utf8');
  const errors = checkSidecar(text, licenses);
  assert(errors.length === 0, errors.join('; '));
  if (owner) {
    const sidecar = YAML.parse(text) as { license: string; author_role: string };
    assert(sidecar.license === 'elevenlabs-paid' && sidecar.author_role === 'owner', `${file}: cat recordings require owner / elevenlabs-paid provenance`);
  }
}

check('café activities', () => {
  let bytes = 0;
  const events = ['tap','kibble','scoop','bin','espresso','sip','book','purchase','reward','bell','catch','nip'];
  for (const key of events) {
    const mono = renderActivity(key);
    assert(mono !== null && !!activityCaptions[key], key + ': missing activity audio or caption');
    bytes += mono.byteLength;
    // Four simultaneous cues must still leave room on the effects bus.
    let peak = 0, energy = 0, max = 0;
    const window = Math.round(activityRate * .4);
    for (let i = 0; i < mono.length; i++) {
      peak = Math.max(peak, Math.abs(mono[i]!));
      energy += mono[i]! ** 2 - (mono[i-window] ?? 0) ** 2;
      max = Math.max(max, energy / window);
    }
    assert(peak < .3 && max > .0001 && max < .003, key + ': unexpected peak or 400 ms RMS');
    assert(mono[0] === 0 && mono.at(-1) === 0, key + ': abrupt start or end');
  }
  assert(renderActivity('cat.meow') === null, 'Activity foley may only render its own events');
  assert(bytes < 1.5 * 1024 ** 2, 'Activity foley exceeds the decoded memory allowance');
  console.log('Café activities: ' + events.length + ' original cues, ' + bytes + ' bytes decoded.');
});

check('harness walk', () => {
  provenance('audio/sfx/sidewalk/walk.ts');
  let bytes = 0;
  for (const key of Object.keys(captions) as WalkCue[]) {
    const pcm = renderWalk(key);
    bytes += pcm.byteLength;
    const peak = pcm.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
    assert(peak > .02 && peak < .24 && pcm[0] === 0 && pcm.at(-1) === 0 && !!captions[key], key + ': invalid walk cue');
  }
  assert(bytes <= 560000, 'Walk foley exceeds memory budget');
  const file = 'public/assets/audio/linden_walk.mid';
  provenance(file);
  assert(digest(file) === digest('audio/cues/linden_walk.mid'), 'Rebuild the walking score');
  const midi = inspectMidi(readFileSync(file));
  for (const bank of ['cafe_bank', 'c64_bank']) {
    const presets = inspectSoundfont(readFileSync('public/assets/audio/' + bank + '.sf3'));
    for (const preset of midi.presets) assert(presets.has(preset), bank + ': missing program ' + preset);
  }
  console.log('Walk foley: ' + Object.keys(captions).length + ' original cues, ' + bytes + ' bytes decoded.');
});

check('cue manifest', () => {
  const raw = json('audio/cues.json');
  const errors = validateSchema(raw, json('audio/cues.schema.json') as Schema);
  assert(errors.length === 0, errors.join('; '));
  const { soundfont, cues } = raw as { soundfont: string; cues: Cue[] };
  provenance(soundfont);
  const bank = readFileSync(soundfont), presets = inspectSoundfont(bank), used = new Set<string>(), ids = new Set<string>();
  for (const cue of cues) check(cue.id, () => {
    assert(!ids.has(cue.id), 'Duplicate cue ID'); ids.add(cue.id);
    provenance(cue.midi);
    const midi = inspectMidi(readFileSync(cue.midi));
    assert(midi.ppq === cue.ppq, 'PPQ differs from manifest');
    assert(midi.tempos.length === 1 && Math.abs(60_000_000 / midi.tempos[0]! - cue.tempoBpm) < 0.001, 'Tempo differs from manifest');
    assert(cue.loopEnd - cue.loopStart === cue.bars * cue.beatsPerBar * cue.ppq, 'Loop does not span declared bars');
    for (const [name, tick] of [['loopStart', cue.loopStart], ['loopEnd', cue.loopEnd]] as const) {
      const markers = midi.markers.get(name);
      assert(markers?.length === 1 && markers[0] === tick, `Missing or mismatched ${name} marker`);
    }
    assert(midi.ends.every((tick) => tick === cue.loopEnd), 'Track must finish at loopEnd');
    assert(midi.channels.size <= 16, 'More than 16 channels');
    assert(Object.values(cue.voices).every((cap) => midi.peak <= cap), 'Peak voices exceed tier cap');
    for (const preset of midi.presets) { assert(presets.has(preset), `Program ${preset} absent from bank`); used.add(preset); }
    assert(cue.liveChanges.every((change) => midi.channels.has(change.channel)), 'Live change targets an unused channel');
    console.log(`${cue.id}: type 1, ${cue.bars} bars, ${midi.channels.size} channels, peak ${midi.peak} held voices (Low cap ${cue.voices.low}).`);
  });
  assert([...presets].every((preset) => used.has(preset)), 'SoundFont contains an unused instrument');
  console.log(`SF3: ${bank.length} bytes; ${presets.size} presets, within 12 MB.`);
});

function digest(file: string): string {
  const bytes = readFileSync(file);
  const oid = bytes.length < 256 && bytes.toString().match(/^version https:\/\/git-lfs.github.com\/spec\/v1\noid sha256:([a-f0-9]{64})/);
  return oid ? oid[1]! : createHash('sha256').update(bytes).digest('hex');
}
check('Maven voice', () => {
  for (const ext of ['webm','m4a']) {
    const file = 'public/assets/audio/maven/voice.' + ext;
    provenance(file);
    const stamp = YAML.parse(readFileSync(file + '.prov.yaml','utf8'));
    const bytes = readFileSync(file);
    assert(stamp.sha256 === digest(file) && stamp.license === 'original', file + ': stale voice bank');
    for (const [path, hash] of Object.entries(stamp.inputs)) {
      assert(digest(path) === hash, path + ': re-export with node tools/audio/maven-bank.ts');
    }
    assert(bytes.length < 64000 && bytes.includes(ext === 'webm' ? 'OpusHead' : 'mp4a'), file + ': wrong codec or size');
    assert(stamp.momentary <= -20 && stamp.momentary >= -30 && stamp.truePeak <= -1, file + ': out of level');
    console.log(file, bytes.length, 'bytes', stamp.momentary, 'LUFS max momentary', stamp.truePeak, 'dBTP');
  }
});

check('owner cat manifest', () => {
  const delivery = 'public/assets/audio/sfx/cat';
  const shipped = new Set<string>(), events = new Set<string>();
  const sizes = { webm: 0, m4a: 0 };
  let decoded = 0;
  const manifest = json('audio/sfx/cat/manifest.json') as { version: number; sounds: CatSound[] };
  assert(manifest.version === 1 && Array.isArray(manifest.sounds), 'Expected v1 sounds array');
  const expected = [...readFileSync('README.md', 'utf8').matchAll(/\| `(sfx_cat_[a-z0-9_]+)_01\.(wav|mp3)` \| ([\d.]+) \| (\d+) \|/g)];
  assert(expected.length === 31 && manifest.sounds.length === expected.length, 'Expected all 31 README sounds');
  const stems = new Set<string>(), allowedFiles = new Set<string>();
  let pending = 0, takes = 0;
  for (const [index, sound] of manifest.sounds.entries()) {
    const row = expected[index]!;
    assert(sound.stem === row[1] && !stems.has(sound.stem), `Unknown, reordered or duplicate stem ${sound.stem}`); stems.add(sound.stem);
    assert(sound.seconds === Number(row[3]) && sound.takes === Number(row[4]), `${sound.stem}: duration/takes differ from README`);
    assert(sound.sourceFormat === row[2] && ['pending', 'ready'].includes(sound.status), `${sound.stem}: invalid source/status`);
    assert(typeof sound.caption === 'string' && sound.caption.trim().length > 0, `${sound.stem}: missing caption`);
    assert(Array.isArray(sound.events) && sound.events.length > 0 && sound.events.every((event) => /^cat\.[a-z_.]+$/.test(event)), `${sound.stem}: invalid events`);
    for (const id of sound.events) { assert(!events.has(id), 'Duplicate event ' + id); events.add(id); }
    assert(sound.loop === sound.stem.endsWith('_loop') && (sound.loop
      ? sound.loopStart >= 0 && sound.loopEnd !== null && Math.abs(sound.loopEnd - sound.loopStart - sound.seconds) < .25
      : sound.loopStart === 0 && sound.loopEnd === null), `${sound.stem}: invalid loop points`);
    assert(sound.requiredBy === (index < 20 ? 'M2' : 'M5'), `${sound.stem}: invalid milestone`);
    for (let take = 1; take <= sound.takes; take++) {
      const stem = `${sound.stem}_${String(take).padStart(2, '0')}`;
      const names = [`${stem}.${sound.sourceFormat}`];
      if (sound.loop) names.push(`${stem}.wav`); // Owner's documented alternative to MP3 loops.
      names.forEach((name) => allowedFiles.add(name));
      if (sound.status === 'ready') {
        assert(Number.isFinite(sound.gainDb), stem + ': missing mix gain');
        const sources = names.map(n => 'audio/sfx/cat/src/' + n).filter(p => existsSync(p));
        assert(sources.length === 1, stem + ': expected one original');
        const source = sources[0]!, hash = digest(source);
        const meta = YAML.parse(readFileSync(source + '.prov.yaml', 'utf8'));
        assert(hash === meta.sha256 && meta.prompt && meta.settings?.plan, source + ': missing or stale provenance');
        for (const ext of ['webm','m4a'] as const) {
          const name = stem + '.' + ext, file = delivery + '/' + name;
          shipped.add(name);
          provenance(file, true);
          const stamp = YAML.parse(readFileSync(file + '.prov.yaml','utf8')), info = stamp.processing;
          assert(stamp.sha256 === digest(file) && stamp.source === source && info.sourceSha256 === hash, file + ': stale encode');
          assert(info.truePeak <= -1 && info.momentary <= -20 && info.momentary > -35, file + ': out of level');
          assert(info.samples > (sound.loopEnd ?? 0) * 48000, file + ': invalid length');
          const bytes = readFileSync(file);
          assert(bytes.includes(ext === 'webm' ? 'OpusHead' : 'mp4a'), file + ': wrong codec or unresolved pointer');
          sizes[ext] += bytes.length;
          if (ext === 'webm') decoded += info.samples * 4;
        }
      }
    }
    if (sound.status === 'pending') pending++;
    takes += sound.takes;
  }
  assert(takes === 63, 'Expected 63 owner takes');
  const source = 'audio/sfx/cat/src';
  if (existsSync(source)) for (const file of readdirSync(source)) {
    if (file.startsWith('.') || file === 'README.md' || file.endsWith('.prov.yaml')) continue;
    assert(allowedFiles.has(file), `${file}: violates README file naming / take count`);
    provenance(`${source}/${file}`, true);
  }
  if (existsSync(delivery)) for (const file of readdirSync(delivery)) {
    if (!file.startsWith('.')) assert(shipped.has(file.replace(/\.prov\.yaml$/, '')), file + ': unexpected cat delivery');
  }
  console.log('Cat audio bytes', { ...sizes, decoded });
  assert(Math.max(sizes.m4a,sizes.webm) < 1_000_000 && decoded < 30_000_000, 'Cat audio exceeds budget');
  if (process.argv.includes('--milestone=M7')) assert(pending === 0, 'M7 requires every cat sound');
  console.log(`Cat sounds: ${manifest.sounds.length} entries / ${takes} takes; ${pending} pending owner deliveries (warning until M7).`);
});

if (problems.length > 0) { console.error(`Audio check failed:\n${problems.join('\n')}`); process.exit(1); }
console.log('Audio source and cat delivery checks passed.');
