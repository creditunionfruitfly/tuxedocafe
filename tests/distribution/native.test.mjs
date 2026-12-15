import { test } from 'node:test';
import { generateKeyPairSync } from 'node:crypto';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { seal, unseal, verify } from '../../.github/scripts/candidate.mjs';
import config from '../../src-tauri/tauri.conf.json' with {type:'json'};
import product from '../../package.json' with {type:'json'};

test('the native package has the reviewed identifier, version, local assets and no service worker',()=>{
  assert.equal(config.identifier,'com.hubbadah.tuxedocafe');
  assert.equal(config.version,'../package.json');
  assert.ok(readFileSync('src-tauri/Cargo.toml','utf8').includes('version = "'+product.version+'"'));
  const root='src-tauri/'+config.build.frontendDist;
  for (const [channel, folder] of [['native', root], ['itch', 'candidate/itch'], ['pages', 'dist']]) {
    const info = JSON.parse(readFileSync(folder+'/version.json'));
    if (channel !== 'pages') assert.equal(info.channel, channel);
    assert.equal(info.version, product.version);
    assert.equal(info.candidate, product.candidate);
  }
  for(const file of ['index.html','assets/art/env_cafe.glb','assets/audio/cafe_bank.sf3','assets/art/welcome.webp']) assert.ok(existsSync(root+'/'+file),file);
  for(const file of ['sw.js','itch','films','listing','compliance']) assert.ok(!existsSync(root+'/'+file));
  assert.throws(()=>verify('linux',Buffer.from('not a package')));
});
test('only the release key opens a complete authenticated package',()=>{
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:3072});
  const bytes=Buffer.from('candidate test');
  const data=seal(bytes,publicKey);
  assert.deepEqual(unseal(data,privateKey),bytes);
  data[410]^=1;
  assert.throws(()=>unseal(data,privateKey));
});
