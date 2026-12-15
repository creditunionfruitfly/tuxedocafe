import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const cwd = 'candidate/itch';
const info = JSON.parse(readFileSync(cwd+'/version.json'));
const files = readdirSync(cwd,{recursive:true}).filter(file=>statSync(cwd+'/'+file).isFile());
if (info.channel !== 'itch' || !files.includes('index.html') || files.includes('sw.js') ||
    files.some(file=>/(^|\/)(itch|launch-data|films|compliance)\/|\.prov\.yaml$/.test(file)) ||
    files.length > 1000 || files.reduce((n,path)=>n+statSync(cwd+'/'+path).size,0)>500e6 ||
    /(?:href|src)="\//.test(readFileSync(cwd+'/index.html','utf8'))) throw Error('Invalid HTML5 package');
const folder = resolve('itch/builds');
mkdirSync(folder,{recursive:true});
const name = ['TuxedoCafe',info.version,info.candidate,'HTML5.zip'].filter(Boolean).join('-');
const file = folder+'/'+name;
execFileSync('zip',['-q','-X','-FS',file,...files], {cwd});
execFileSync('unzip',['-tq',file]);
const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
writeFileSync(file+'.sha256', sha256+'  '+name+'\n');
writeFileSync(file+'.json',JSON.stringify({...info,files:files.length,sha256},null,2)+'\n');
console.log(name,files.length,sha256);
