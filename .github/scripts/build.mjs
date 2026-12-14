import { build } from 'vite';
const target = process.argv[2];
if (!['itch', 'native'].includes(target)) throw Error('Expected itch or native');
process.env.CAFE_TARGET = target;
await build();
if (target === 'native') {
  const { readdirSync, readFileSync, writeFileSync } = await import('node:fs');
  const { nativeBasis } = await import('../../tools/engine/native-basis.mjs');
  const folder = 'candidate/native/bundle/';
  const wrapper = readdirSync(folder).find(file => /^basis_transcoder-.*\.js$/.test(file));
  if (!wrapper) throw Error('Missing native Basis wrapper');
  writeFileSync(folder + wrapper, nativeBasis(readFileSync(folder + wrapper,'utf8')));
}
