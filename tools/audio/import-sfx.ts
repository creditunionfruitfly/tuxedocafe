// node tools/audio/import-sfx.ts [selection.json] — see audio/sfx/cat/README.md
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import YAML from 'yaml';
import { rate, trimCat } from './cat-trim.ts';

interface Selection {
  date: string; plan: string; model: string; influence: number;
  takes: Record<string, number[]>;
  overrides?: Record<string, { prompt: string; influence: number }>;
}
interface Sound {
  stem: string; takes: number; seconds: number; sourceFormat: string; loop: boolean;
  loopStart: number; loopEnd: number | null; status: string; gainDb: number;
}
const root = 'audio/sfx/cat', target = 'public/assets/audio/sfx/cat';
const manifest = JSON.parse(readFileSync(root + '/manifest.json', 'utf8')) as { version: number; sounds: Sound[] };
const select: Selection | undefined = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : undefined;
const prompts = new Map([...readFileSync('README.md','utf8').matchAll(/\| `(sfx_cat_\w+)_01\.\w+` \| [\d.]+ \| \d+ \| (.+?) \|/g)].map(m => [m[1], m[2]]));
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const raw = ['-f','f32le','-ar',String(rate),'-ac','1','-i','pipe:0'];
const base = ['-nostdin','-hide_banner','-nostats'];
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const software = execFileSync(ffmpeg,['-version'],{encoding:'utf8'}).split('\n')[0]!.split(' Copyright')[0];

function measure(input: Buffer | string) {
  const file = typeof input === 'string';
  const result = spawnSync(ffmpeg,[...base,...(file ? ['-i',input] : raw),
    '-af','apad=pad_dur=0.4,ebur128=peak=true:framelog=info','-f','null','-'], { input: file ? undefined : input });
  const log = result.stderr.toString();
  const momentary = Math.max(...[...log.matchAll(/ M:\s*(-?[\d.]+)/g)].map(m => Number(m[1])));
  const truePeak = Number(log.match(/Peak:\s*(-?[\d.]+) dBFS/)?.[1]);
  if (result.status || !Number.isFinite(momentary + truePeak) || momentary < -95) throw Error(log.slice(-450));
  return { momentary, truePeak };
}
function original(sound: Sound, n: number, path: string) {
  if (!select) {
    const sidecar = YAML.parse(readFileSync(path + '.prov.yaml','utf8'));
    if (sidecar.sha256 !== hash(path)) throw Error('Source changed, supply its selection receipt: ' + path);
    return sidecar;
  }
  const chosen = select.takes[sound.stem], custom = select.overrides?.[sound.stem];
  const prompt = custom?.prompt ?? prompts.get(sound.stem);
  if (!chosen || chosen.length !== sound.takes || new Set(chosen).size !== sound.takes ||
      !chosen.every(i => Number.isInteger(i) && i >= 1 && i <= 4) || !prompt || !select.plan) throw Error(sound.stem);
  const meta = { source:'https://elevenlabs.io/app/sound-effects', tool:'ElevenLabs Sound Effects', date:select.date,
    author_role:'owner', license:'elevenlabs-paid', prompt, sha256:hash(path),
    settings:{ plan:select.plan, model:select.model, influencePercent:custom?.influence ?? select.influence,
      seconds:sound.seconds, looping:sound.loop, take:chosen[n-1], promptEnhancement:false },
    notes:'Created via Safari by Codex at the project owner’s explicit request in the owner’s paid workspace. Original download.' };
  writeFileSync(path + '.prov.yaml',YAML.stringify(meta));
  return meta;
}
function encode(samples: Float32Array, output: string, webm: boolean) {
  const input = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  const ref = measure(input);
  let db = -20.1 - ref.momentary;
  // Catch only high-crest transients before encoding. Measure the decoded
  // deliverable, including any intersample overshoot introduced by the codec.
  let limit = .62;
  for (let pass = 0; pass < 10; pass++) {
    const limiter = ref.truePeak + db > -3 ? ',alimiter=attack=1:release=12:level=0:latency=1:limit=' + limit : '';
    execFileSync(ffmpeg,[...base,'-loglevel','error','-y',...raw,'-af','volume=' + db + 'dB' + limiter,
      ...(webm ? ['-c:a','libopus','-b:a','48k','-vbr','off','-frame_duration','40','-fflags','+bitexact']
        : ['-c:a','aac','-b:a','46k','-movflags','+faststart']),output],{input});
    const levels = measure(output);
    if (levels.truePeak <= -1 && levels.momentary <= -20 && (levels.momentary >= -20.5 || pass >= 4))
      return { ...levels, gainDb:Number(db.toFixed(2)) };
    if (pass >= 3) { db += Math.min(-20.3 - levels.momentary, -1.5 - levels.truePeak); continue; }
    if (levels.truePeak > -1) limit *= .85;
    db += (-20.2 - levels.momentary) * (pass ? .55 : 1);
  }
  throw Error('Unable to level ' + output);
}

mkdirSync(target,{recursive:true});
for (const sound of manifest.sounds) {
  for (let n = 1; n <= sound.takes; n++) {
    const stem = sound.stem + '_' + String(n).padStart(2,'0');
    const basePath = root + '/src/' + stem;
    const path = sound.loop && existsSync(basePath + '.wav') ? basePath + '.wav' : basePath + '.' + sound.sourceFormat;
    const source = original(sound,n,path);
    const pcm = execFileSync(ffmpeg,[...base,'-loglevel','error','-i',path,'-ac','1','-ar',String(rate),
      '-af','highpass=f=12:poles=2','-f','f32le','pipe:1'],{maxBuffer:4_000_000});
    const { samples,loopStart,loopEnd } = trimCat(new Float32Array(pcm.buffer,pcm.byteOffset,pcm.byteLength/4),sound.loop,sound.seconds);
    sound.loopStart = loopStart;
    sound.loopEnd = loopEnd;
    for (const ext of ['webm','m4a']) {
      const output = target + '/' + stem + '.' + ext;
      const levels = encode(samples,output,ext==='webm');
      const meta = { ...source, source:path, tool:software, sha256:hash(output),
        notes:'Prepared by tools/audio/import-sfx.ts from the selected ElevenLabs download. Mono 48 kHz.',
        processing:{ ...levels, samples:samples.length, sourceSha256:source.sha256 } };
      writeFileSync(output + '.prov.yaml',YAML.stringify(meta));
    }
    console.log(stem, (samples.length/rate).toFixed(3));
  }
  sound.status = 'ready';
}
writeFileSync(root + '/manifest.json','{\n  "version": 1,\n  "sounds": [\n' +
  manifest.sounds.map(s => '    ' + JSON.stringify(s)).join(',\n') + '\n  ]\n}\n');
