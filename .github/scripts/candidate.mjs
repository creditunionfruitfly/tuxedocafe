// One envelope per package. Only the local verification machine has the RSA private key.
import { createCipheriv, createDecipheriv, publicEncrypt, privateDecrypt, createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import product from '../../package.json' with {type:'json'};
import config from '../../src-tauri/tauri.conf.json' with {type:'json'};

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const magic = Buffer.from('TUX1');
export function seal(payload, publicKey) {
  const key = randomBytes(32), iv = randomBytes(12);
  const wrapped = publicEncrypt({key:publicKey,oaepHash:'sha256'},key);
  const cipher = createCipheriv('aes-256-gcm',key,iv);
  return Buffer.concat([magic,wrapped,iv,cipher.update(payload),cipher.final(),cipher.getAuthTag()]);
}
export function unseal(payload, privateKey) {
  if (!payload.subarray(0,4).equals(magic)) throw Error('Unknown package');
  const key = privateDecrypt({key:privateKey,oaepHash:'sha256'},payload.subarray(4,388));
  const decipher = createDecipheriv('aes-256-gcm',key,payload.subarray(388,400));
  decipher.setAuthTag(payload.subarray(-16));
  return Buffer.concat([decipher.update(payload.subarray(400,-16)),decipher.final()]);
}
const formats = {
  windows:['exe','Run the x64 NSIS installer in a Windows test account. Check the publisher before installing.'],
  macos:['zip','Unzip and move Tuxedo Café to Applications. Universal build for macOS 13 or newer.'],
  linux:['AppImage','On x86-64 Linux, make the AppImage executable and launch with WebKitGTK and WebGL2 available.'],
  android:['apk','Install on a test device with adb install -r. This test key is temporary. Export the visit before uninstalling.'],
  play:['aab','Verify the upload signature. Use internal testing in Play Console after approval.'],
  ios:['zip','Unzip and install on a booted arm64 simulator with xcrun simctl install booted followed by the app path.'],
  device:['zip','Unzip the device archive for validation in Xcode Organizer. No upload is authorized.'],
};
export function verify(target,bytes) {
  if (!Object.hasOwn(formats,target)) throw Error('Unknown target');
  const signature = target==='linux'?'7f454c46':target==='windows'?'4d5a':'504b0304';
  if (bytes.length<1e6 || !bytes.subarray(0,4).toString('hex').startsWith(signature)) throw Error('Invalid '+target+' binary');
}
function notices() {
  const metadata = JSON.parse(execFileSync('cargo',['metadata','--locked','--format-version','1','--manifest-path','src-tauri/Cargo.toml'],{maxBuffer:64e6}));
  const texts = new Set();
  const list = metadata.packages.filter(p=>p.source).map(p=>{
    const folder = dirname(p.manifest_path);
    for (const file of readdirSync(folder,{withFileTypes:true})) {
      if (file.isFile() && /^(license|copying|notice)/i.test(file.name)) texts.add(readFileSync(join(folder,file.name),'utf8'));
    }
    return [p.name,p.version,p.license,p.repository].join(' ');
  });
  return [readFileSync('candidate/native/notices.txt','utf8'),...list,...texts].join('\n');
}
function pack(target,file) {
  const version = JSON.parse(readFileSync('candidate/native/version.json'));
  const commit = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  if (version.commit!==commit || version.version!==product.version || version.channel!=='native' ||
    version.candidate!==product.candidate || config.identifier!=='com.hubbadah.tuxedocafe') throw Error('Wrong source or bundle');
  const bytes=readFileSync(file);
  verify(target,bytes);
  const manifest = {...version,target,identifier:config.identifier,sha256:sha(bytes),size:bytes.length};
  const header=Buffer.from(JSON.stringify({manifest,notices:notices()})+'\n');
  const envelope=seal(Buffer.concat([header,bytes]),readFileSync('.github/rc1-public.pem'));
  mkdirSync('candidate/sealed',{recursive:true});
  writeFileSync('candidate/sealed/'+target+'.tux',envelope);
  console.log(JSON.stringify({...manifest,envelope:sha(envelope)}));
}
function unpack(path,commit) {
  const message=unseal(readFileSync(path),readFileSync(join(homedir(),'.config/tuxedocafe/rc1.pem')));
  const split=message.indexOf(10);
  const {manifest,notices}=JSON.parse(message.subarray(0,split));
  const bytes=message.subarray(split+1), {target,version,candidate,identifier,sha256,size}=manifest;
  verify(target,bytes);
  if (manifest.commit!==commit || version!==product.version || candidate!==product.candidate ||
      identifier!==config.identifier || sha(bytes)!==sha256 || size!==bytes.length ||
      basename(path)!==target+'.tux') throw Error('Wrong or damaged candidate');
  const dir='itch/builds/'+target;
  const filename=['TuxedoCafe',version,candidate,target].filter(Boolean).join('-')+'.'+formats[target][0];
  mkdirSync(dir,{recursive:true});
  for (const [name,data] of Object.entries({[filename]:bytes,'manifest.json':JSON.stringify(manifest,null,2),
    'INSTALL.txt':formats[target][1]+'\nRequires WebGL 2. Use Settings → Export visit before replacing data.',
    'NOTICES.txt':notices,'SHA256SUMS':sha256+'  '+filename+'\n'})) writeFileSync(join(dir,name),data);
  console.log(filename,sha256,commit);
}
if (import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [, ,action,a,b] = process.argv;
  if (action==='seal') pack(a,b);
  else if (action==='verify') unpack(a,b);
  else if (action==='lock') {
    if (!existsSync('src-tauri/Cargo.lock')) throw Error('No lock');
    execFileSync('cargo',['metadata','--locked','--format-version','1','--manifest-path','src-tauri/Cargo.toml'],{maxBuffer:64e6});
  } else throw Error('Use seal TARGET FILE, verify FILE COMMIT or lock');
}
