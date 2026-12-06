/* global document, WebGL2RenderingContext */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const base=process.env.LIGHTING_REVIEW_URL??'http://127.0.0.1:4197/tuxedocafe/';
const out=process.env.LIGHTING_REVIEW_OUT??'/tmp/m3-night-before';
const revision=process.env.LIGHTING_REVIEW_REVISION??'c4fec93';
const requested=new Set(process.argv.slice(2));
const cases=[['ultra','room','night'],['ultra','window','night'],['ultra','outdoor','night'],['desktop','room','night'],['phone','room','night'],['low','room','night'],['ultra','room','noon'],['desktop','room','noon'],['ultra','room','overcast'],['ultra','room','night','cats'],['phone','room','night','cats']];
if(requested.has('desktop-window-night'))cases.push(['desktop','window','night']);
const known=new Set(cases.map(c=>c.filter(Boolean).join('-')));
for(const name of requested)if(!known.has(name))throw new Error('Unknown night review case: '+name);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const report=[];
try {
 const context=await browser.newContext({viewport:{width:1024,height:640},deviceScaleFactor:1,timezoneId:'America/New_York'});
 await context.addInitScript(()=>{const original=WebGL2RenderingContext.prototype.linkProgram;WebGL2RenderingContext.prototype.linkProgram=function(program){original.call(this,program);(globalThis.__nightPrograms??=[]).push({gl:this,program});};});
 const page=await context.newPage();await page.clock.setFixedTime(new Date('2026-12-05T00:00:00-05:00'));
 for(const [tier,view,phase,cast] of cases.filter(c=>!requested.size||requested.has(c.filter(Boolean).join('-')))){
  const errors=[],failures=[],bakeRequests=[];
  const onError=e=>errors.push(e.message),onConsole=m=>{if(m.type()==='error')errors.push(m.text());},onResponse=r=>{if(r.status()>=400)failures.push({url:r.url(),status:r.status()});},onRequest=r=>{if(/cafe-daylight\.(json|png)/.test(r.url()))bakeRequests.push(r.url());};
  page.on('pageerror',onError);page.on('console',onConsole);page.on('response',onResponse);page.on('request',onRequest);
  const name=[tier,view,phase,cast].filter(Boolean).join('-'),url=new URL(base);
  url.searchParams.set('tier',tier);url.searchParams.set('time',phase==='noon'?'12:00':'00:00');url.searchParams.set('weather',phase==='overcast'?'overcast':'clear');
  if(view!=='room'){url.searchParams.set('lookdev','cafe');url.searchParams.set('view',view);}if(cast)url.searchParams.set('flags',cast);
  const start=performance.now();await page.goto(url.href);await page.waitForFunction(()=>document.body.dataset.ready==='true',undefined,{timeout:90000});
  const readyMs=performance.now()-start,metrics=await page.evaluate(()=>({...document.body.dataset}));
  await page.addStyleTag({content:'body > :not(canvas){visibility:hidden!important} body:before,body:after{display:none!important}'});
  await page.screenshot({path:`${out}/${name}.png`});
  const samplerCheck=await page.evaluate(()=>{let maxActiveSamplers=0,maxTextureUnits=0;for(const {gl,program} of globalThis.__nightPrograms??[]){if(!gl.isProgram(program))continue;maxTextureUnits=gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS);let count=0;for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++){const u=gl.getActiveUniform(program,i);if([gl.SAMPLER_2D,gl.SAMPLER_CUBE,gl.SAMPLER_3D,gl.SAMPLER_2D_SHADOW,gl.SAMPLER_2D_ARRAY].includes(u.type))count+=u.size;}maxActiveSamplers=Math.max(maxActiveSamplers,count);}return {maxActiveSamplers,maxTextureUnits};});
  const row={name,sourceRevision:revision,url:url.href,readyMs,metrics,samplerCheck,errors,failures,bakeRequests};report.push(row);console.log(JSON.stringify(row));
  await writeFile(`${out}/report-${name}.json`,JSON.stringify(row,null,2));await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));
  page.off('pageerror',onError);page.off('console',onConsole);page.off('response',onResponse);page.off('request',onRequest);
 }
} finally {await browser.close();}
