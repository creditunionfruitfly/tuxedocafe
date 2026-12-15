import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { Plugin } from 'vite';

export function pagesGame(channel: string, base: string): boolean {
  return !['itch', 'native'].includes(channel) && !/^m\d+$/.test(channel) && !/\/m\d+\//.test(base);
}

const notices = () => [
  'Nunito · SIL Open Font License', readFileSync('public/assets/art/maven-ui/Nunito-OFL.txt','utf8'),
  'Basis Universal · Apache-2.0 · https://github.com/BinomialLLC/basis_universal',
  'Native builds adapt the Basis JavaScript bindings for static dispatch.',
  'meshoptimizer decoder · Copyright (C) 2016-2026 Arseny Kapoulkine · MIT',
  ...['three', 'spessasynth_lib', 'spessasynth_core'].map(name => {
  const folder = join('node_modules', name);
  const { version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  return `${name} ${version} · ${license}\n${readFileSync(join(folder, 'LICENSE'), 'utf8')}`;
})].join('\n\n');

export function distribution(out: string, base: string, channel: string): Plugin {
  const pages = pagesGame(channel, base);
  return {
    name: 'tuxedo:distribution',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('</head>', `<link rel="apple-touch-icon" href="${base}assets/art/icon-192.png">
${pages ? `<link rel="manifest" href="${base}game.webmanifest">` : ''}
</head>`);
    },
    writeBundle() {
      const write = (file: string, contents: string) => writeFileSync(join(out, file), contents);
      write('notices.txt', 'Tuxedo Café · Hubbadah Games\nOriginal score and café art · Owner-supplied ElevenLabs cat recordings\n\n' + notices());
      // Public source records are validated in CI but need not be in the install.
      for (const path of readdirSync(out, {recursive:true, encoding:'utf8'})) {
        if (path.endsWith('.prov.yaml') || path.endsWith('.gitkeep')) unlinkSync(join(out, path));
      }
      if (!pages) return;
      write('game.webmanifest', JSON.stringify({
        id:'./', name:'Tuxedo Café', short_name:'Tuxedo Café', start_url:'./', scope:'./',
        display:'standalone', orientation:'landscape', background_color:'#dce9df', theme_color:'#214b4c',
        icons:[192,512].map(n => ({ src:`assets/art/icon-${n}.png`, sizes:`${n}x${n}`, type:'image/png' })),
      }));
      const entries = readdirSync(out, {recursive:true, withFileTypes:true})
        .filter(e => e.isFile() && e.name !== 'sw.js')
        .map(e => {
          const file = join(e.parentPath, e.name);
          const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
          return [file.slice(out.length + 1).split(sep).join('/'), hash];
        }).sort();
      write('sw.js', readFileSync('tools/engine/offline-worker.js','utf8').replace('/* FILES */[]', () => JSON.stringify(entries)));
    },
  };
}
