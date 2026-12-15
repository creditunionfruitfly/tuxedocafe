import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';

const base = process.env.VITE_BASE || '/tuxedocafe/';
let paused = true, update = false, corrupt = false;
const version = readFileSync('dist/version.json','utf8');
const hash = data => createHash('sha256').update(data).digest('hex');
const oldChunk = readFileSync('dist/sw.js','utf8').match(/bundle\/downtown-[\w-]+\.js/)[0];
const newChunk = 'bundle/downtown-replaced.js';
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.webmanifest':'application/manifest+json','.wasm':'application/wasm','.png':'image/png','.webp':'image/webp'};
const server = createServer((req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path === '/embed') {
    res.setHeader('Content-Type','text/html');
    return res.end('<iframe width="900" height="500" src="/uploads/731/index.html?tier=low"></iframe>');
  }
  const embed = path.startsWith('/uploads/731/');
  if (!embed && !path.startsWith(base)) return res.writeHead(404).end();
  const file = path.slice(embed?'/uploads/731/'.length:base.length) || 'index.html';
  if (file === 'notices.txt' && paused) return res.writeHead(503).end();
  try {
    let data = readFileSync((embed?'candidate/itch/':'dist/')+(file===newChunk ? oldChunk : file));
    if (update && file==='sw.js') data = data.toString().replace(oldChunk,newChunk).replace(hash(version),hash(version+' '));
    if (update && file==='version.json') data = version+' ';
    if (corrupt && file==='notices.txt') data = 'truncated';
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin = 'http://127.0.0.1:'+server.address().port;
after(()=>server.close());
const browser = await chromium.launch(process.env.HARDWARE_GL==='1'?{channel:'chromium',args:['--enable-gpu','--use-angle=metal']}:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
after(()=>browser.close());

test('HTML5 runs below an arbitrary upload path in a frame with no offline worker',async()=>{
  const page=await browser.newPage();
  const failed=[];
  page.on('pageerror',e=>failed.push(e.message));
  page.on('response',r=>{if(!r.ok())failed.push(r.url());});
  await page.goto(origin+'/embed');
  const frame=page.frameLocator('iframe');
  await frame.locator('body[data-ready=true]').waitFor({timeout:60000});
  await frame.locator('#start').click();
  await frame.locator('#welcome-continue').click();
  await frame.locator('#patron-name').waitFor();
  assert.equal(await frame.locator('link[rel=manifest]').count(),0);
  assert.deepEqual(failed,[]);
  await page.close();
});
test('interrupted installation resumes, a broken update keeps the old cache, a complete update replaces it, then offline boot works',async()=>{
  const page=await browser.newPage();
  page.setDefaultTimeout(90000);
  await page.goto(origin+base+'?tier=low');
  const status=page.locator('section:has(>strong:text-is("Play offline")) [role=status]');
  const waitFor=async text=>status.filter({hasText:text}).waitFor({state:'attached'});
  await waitFor('paused');
  assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),false);
  paused=false;
  const retry=async()=>page.getByText('Retry download',{exact:true}).first().evaluate(b=>b.click());
  await retry();
  await waitFor('Ready to play offline');
  const keys=()=>page.evaluate(()=>globalThis.caches.keys());
  const installed=await keys();
  assert.equal(installed.length,1);
  const refresh=()=>page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update();});
  // A successful HTTP response with the wrong bytes must not replace a visit.
  corrupt=update=true;
  await refresh();
  await waitFor('paused');
  assert.ok((await keys()).includes(installed[0]));
  corrupt=false;
  await refresh();
  await page.waitForFunction(async path=>!!await globalThis.caches.match(path),base+newChunk);
  await waitFor('Ready to play offline');
  await page.context().setOffline(true);
  assert.ok(await page.evaluate(async path=>(await fetch(path)).ok,base+oldChunk));
  await page.reload();
  await page.locator('body[data-ready=true]').waitFor();
  await page.locator('#start').click();
  await page.locator('#welcome-continue').waitFor();
  assert.ok(await page.evaluate(async path=>(await fetch(path)).ok,base+'assets/art/env_sidewalk.glb'));
  assert.equal(await page.evaluate(path=>fetch(path).then(()=>true,()=>false),base+'m7/'),false);
  await page.close();
});
