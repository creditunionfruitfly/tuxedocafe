// Optional offline export. FFMPEG=/path/to/ffmpeg node tools/audio/maven-bank.ts
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import YAML from 'yaml';
import cues from '../../audio/sfx/maven/cues.json' with { type: 'json' };
import { renderVoice, voiceRate } from '../../audio/sfx/maven/render.ts';

const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const tool = execFileSync(ffmpeg, ['-version'], { encoding: 'utf8' }).split(' Copyright')[0];
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const folder = 'public/assets/audio/maven';
mkdirSync(folder, { recursive: true });
const size = cues.slotSeconds * voiceRate;
const mono = new Float32Array(size * cues.gestures.reduce((n, cue) => n + cue.takes, 0));
for (const { id, first, takes } of cues.gestures) {
  for (let i = 0; i < takes; i++) {
    const audio = renderVoice(id as Parameters<typeof renderVoice>[0], i);
    if (audio.length > size - .06 * voiceRate) throw Error('Insufficient codec padding for ' + id);
    mono.set(audio, (first + i) * size + .02 * voiceRate);
  }
}
const sources = ['audio/sfx/maven/cues.json', 'audio/sfx/maven/phrases.json', 'audio/sfx/maven/render.ts', 'tools/audio/maven-bank.ts'];
const input = Buffer.from(mono.buffer);
for (const ext of ['webm','m4a']) {
  const file = folder + '/voice.' + ext;
  const args = ext === 'webm' ? ['-c:a','libopus','-fflags','+bitexact'] : ['-c:a','aac','-movflags','+faststart'];
  execFileSync(ffmpeg, ['-loglevel','error','-y','-f','f32le','-ar',String(voiceRate),'-ac','1','-i','pipe:0',
    '-ar','48000',...args,'-b:a','44k',file], { input });
  const analysis = spawnSync(ffmpeg, ['-hide_banner','-nostats','-i',file,
    '-af','apad=pad_dur=0.4,ebur128=peak=true:framelog=info','-f','null','-']);
  const log = analysis.stderr.toString();
  const momentary = Math.max(...[...log.matchAll(/ M:\s*(-?[\d.]+)/g)].map(m => Number(m[1])));
  const truePeak = Number(log.match(/Peak:\s*(-?[\d.]+) dBFS/)?.[1]);
  if (analysis.status || !(momentary <= -20 && momentary >= -30 && truePeak <= -1)) throw Error(log.slice(-500));
  const meta = { source:'audio/sfx/maven/render.ts', tool, date:'2026-12-14', license:'original', author_role:'composer',
    notes:'Twelve original synthesized nonverbal reactions in padded 750 ms slots. Mono 48 kHz.',
    inputs:Object.fromEntries(sources.map(path => [path,hash(path)])), sha256:hash(file), momentary, truePeak };
  writeFileSync(file + '.prov.yaml', YAML.stringify(meta));
  console.log(file, readFileSync(file).length, { momentary, truePeak });
}
