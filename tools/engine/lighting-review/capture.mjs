/* global document */
import { chromium } from '@playwright/test';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
const base = process.env.LIGHTING_REVIEW_URL ?? 'http://127.0.0.1:4191/tuxedocafe/';
const out = process.env.LIGHTING_REVIEW_OUT ?? '/tmp/m3-lighting';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const scenarios = process.argv.slice(2).length ? process.argv.slice(2) : ['desktop', 'ultra', 'phone', 'low', 'failure'];
const report = [];
const keepCast=process.env.LIGHTING_REVIEW_KEEP_CAST==='1';
const [width,height]=(process.env.LIGHTING_REVIEW_VIEWPORT??'1024x640').split('x').map(Number);
for (const scenario of scenarios) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage(), errors = [], warnings = [], requests = [], failures = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) failures.push({url:r.url(),status:r.status()}); });
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); if (m.type() === 'warning') warnings.push(m.text()); });
  page.on('request', r => { if (/cafe-daylight\.(png|json)/.test(r.url())) requests.push(new URL(r.url()).pathname); });
  await page.route(/basis_transcoder\.(wasm|js)$/, route => route.fulfill({ path: path.resolve('node_modules/three/examples/jsm/libs/basis', path.basename(new URL(route.request().url()).pathname)), contentType: route.request().url().endsWith('.js') ? 'application/javascript' : 'application/wasm' }));
  // Ignore dev HMR during a matched capture; source changes apply on the next navigation.
  await page.route('**/@vite/client', async route => { const response=await route.fetch(); const source=await response.text(); await route.fulfill({response,body:source.replace(/async function handleMessage\(payload\) \{/, 'async function handleMessage(payload) { if (payload.type !== \'connected\') return;')}); });
  // Instrument only this review session; production source gets no debug globals.
  await page.route('**/src/scenes/cafe.ts*', async route => {
    const response = await route.fetch(), text = await response.text();
    const marker = /return \{\s*scene,/;
    if (!marker.test(text)) throw new Error('Café review hook no longer matches its module.');
    await route.fulfill({ response, body: text.replace(marker, 'globalThis.__lightingReview = {scene,camera,renderer,sun,objects,get residents(){return residents},get shadows(){return shadows},get gi(){return gi}};\n  return {\n    scene,') });
  });
  await page.route('**/src/main.ts*', async route => {
    const response = await route.fetch(), text = await response.text();
    await route.fulfill({ response, body: text.replace('const catView = new CatView(camera)', 'globalThis.__lightingDisplay=display;\n  const catView = new CatView(camera)') });
  });
  if(scenario.endsWith('-base'))await page.route('**/src/render/cat-shadows.ts*',async route=>{const response=await route.fetch();const source=await response.text();await route.fulfill({response,body:source.replace(/export function createCatShadows\(room, tier\) \{/, 'export function createCatShadows(room, tier) { return {texture:null,update(){},dispose(){}};')});});
  if (scenario === 'failure') await page.addInitScript(() => { const RealWorker = globalThis.Worker; globalThis.Worker = class extends RealWorker { constructor(url, options) { if (String(url).includes('/gi/worker')) throw new Error('Review forced GI worker failure'); super(url, options); } }; });
  const start = performance.now(), tier = scenario === 'failure' ? 'ultra' : scenario.split('-')[0];
  await page.goto(`${base}?tier=${tier}&flags=cats&time=12:00&weather=clear`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true', { timeout: 90000 });
  const startup = performance.now() - start;
  await page.waitForTimeout(1000);
  const metrics = await page.evaluate(() => {
    const s = globalThis.__lightingReview, gl = s.renderer.getContext();
    return { ...document.body.dataset, gpuTimer: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'), textureUnits: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), renderer: gl.getParameter(gl.RENDERER), residents: s.residents.map(c => ({ id: c.id, name: c.root.name, position: c.root.position.toArray() })), displayHook: !!globalThis.__lightingDisplay };
  });
  console.log(scenario, JSON.stringify({ startup, ...metrics, errors, requests, failures }));
  await page.addStyleTag({ content: 'body > :not(canvas) {visibility:hidden!important} body:before,body:after {display:none!important}' });
  await page.evaluate(() => { globalThis.requestAnimationFrame = () => 0; });
  await page.waitForTimeout(150);
  const timing = await page.evaluate(async () => {
    const s = globalThis.__lightingReview, display = globalThis.__lightingDisplay, gl = s.renderer.getContext(), extension = gl.getExtension('EXT_disjoint_timer_query_webgl2'), cpu = [], gpu = [];
    const maxActiveSamplers = Math.max(...s.renderer.info.programs.map(p => { let count = 0; for(let i=0;i<gl.getProgramParameter(p.program,gl.ACTIVE_UNIFORMS);i++){const u=gl.getActiveUniform(p.program,i);if([gl.SAMPLER_2D,gl.SAMPLER_CUBE,gl.SAMPLER_3D,gl.SAMPLER_2D_SHADOW].includes(u.type))count+=u.size;}return count;}));
    for(let frame=0;frame<8;frame++){
      const query=extension?gl.createQuery():null; if(query)gl.beginQuery(extension.TIME_ELAPSED_EXT,query); const start=performance.now(); display.render(s.scene,s.camera); if(query)gl.endQuery(extension.TIME_ELAPSED_EXT); gl.finish(); cpu.push(performance.now()-start);
      if(query){for(let i=0;i<100&&!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE);i++)await new Promise(r=>setTimeout(r,5));if(gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)&&!gl.getParameter(extension.GPU_DISJOINT_EXT))gpu.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);gl.deleteQuery(query);}
    }
    cpu.sort((a,b)=>a-b);gpu.sort((a,b)=>a-b);return {cpuMedianMs:cpu[4],gpuMedianMs:gpu[Math.floor(gpu.length/2)]??null,gpuSamples:gpu.length,maxActiveSamplers,glError:gl.getError()};
  });
  const shadowUpdateMs=await page.evaluate(()=>{const s=globalThis.__lightingReview;if(!s.shadows)return null;const dir=s.sun.position.clone().sub(s.sun.target.position).normalize(),start=performance.now();for(let i=0;i<100;i++)s.shadows.update(s.residents,dir);return (performance.now()-start)/100;});
  console.log(scenario,'timing',JSON.stringify({...timing,shadowUpdateMs}));
  await page.evaluate(keepCast => { const s = globalThis.__lightingReview; for(const cat of s.residents)cat.root.visible=keepCast; s.shadows?.update(keepCast?s.residents:[],s.sun.position.clone().sub(s.sun.target.position).normalize()); s.camera.position.set(0,1.6,2.2); s.camera.lookAt(0,1.25,-3); s.camera.updateMatrixWorld(); globalThis.__lightingDisplay.render(s.scene,s.camera); },keepCast);
  await page.screenshot({ path: `${out}/${scenario}-room.png` });
  if (['desktop','phone','low'].includes(scenario)) {
    for(const mode of ['on','off','moved','direction']) {
      await page.evaluate(mode=>{const s=globalThis.__lightingReview,c=s.residents.find(c=>c.id==='mochi');c.root.visible=true;c.root.position.set(mode==='moved'?.2:-.2,0,mode==='moved'?-.4:-.2);c.root.updateWorldMatrix(true,true);s.camera.position.set(.8,.8,1.1);s.camera.lookAt(-.2,.15,-.2);s.camera.updateMatrixWorld();const dir=s.sun.position.clone().sub(s.sun.target.position).normalize();if(mode==='direction')dir.set(.75,.6,-.1).normalize();s.shadows?.update(mode==='off'?[]:[c],dir);globalThis.__lightingDisplay.render(s.scene,s.camera);},mode);
      await page.screenshot({path:`${out}/${scenario}-mochi-${mode}.png`});
    }
  }
  report.push({ scenario, conditions:{query:"time=12:00&weather=clear&flags=cats",cast:"all eight residents and hand loaded",camera:"default main café title camera for metrics",baseline:"-base bypasses only createCatShadows via review route; all other current sources identical"}, startup, metrics, timing: {...timing,shadowUpdateMs,viewport:{width,height},backend:"Chromium SwiftShader software WebGL2; emulated viewport, no physical phone"}, errors, warnings, requests, failures });
  await writeFile(`${out}/report-${scenario}.json`, JSON.stringify(report.at(-1), null, 2));
  await context.close();
}
await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
await browser.close();
