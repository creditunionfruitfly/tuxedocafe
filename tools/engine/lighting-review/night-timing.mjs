/* global document, WebGL2RenderingContext */
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
const revision=process.env.LIGHTING_REVIEW_REVISION;
if(!revision)throw new Error('Set LIGHTING_REVIEW_REVISION to the candidate source commit.');
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const results=[];
try {
 for(const [label,port] of [['original',4197],['candidate',4196]]) {
  const context=await browser.newContext({viewport:{width:1024,height:640},deviceScaleFactor:1,timezoneId:'America/New_York'});
  await context.addInitScript(()=>{
   const states=new WeakMap(),proto=WebGL2RenderingContext.prototype;
   const state=gl=>{let s=states.get(gl);if(!s){s={gl,output:new Set(),program:null,query:null,queries:[],extension:gl.getExtension('EXT_disjoint_timer_query_webgl2')};states.set(gl,s);globalThis.__nightTiming=s;}return s;};
   const link=proto.linkProgram;proto.linkProgram=function(program){link.call(this,program);const s=state(this);if(this.getAttachedShaders(program).some(shader=>this.getShaderSource(shader).includes('uniform sampler2D sceneColor')))s.output.add(program);};
   const use=proto.useProgram;proto.useProgram=function(program){state(this).program=program;return use.call(this,program);};
   for(const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']) {
    const original=proto[method];proto[method]=function(...args){
     const s=state(this),active=globalThis.__measureNight&&s.extension&&s.queries.length<16;
     if(active&&!s.query){s.query=this.createQuery();this.beginQuery(s.extension.TIME_ELAPSED_EXT,s.query);}
     const result=original.apply(this,args);
     if(s.query&&s.output.has(s.program)){this.endQuery(s.extension.TIME_ELAPSED_EXT);s.queries.push(s.query);s.query=null;}
     return result;
    };
   }
  });
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.clock.setFixedTime(new Date('2026-12-05T00:00:00-05:00'));
  await page.goto(`http://127.0.0.1:${port}/tuxedocafe/?tier=phone&flags=cats&time=00:00&weather=clear`);
  await page.waitForFunction(()=>document.body.dataset.ready==='true',undefined,{timeout:90000});
  const before=await page.evaluate(()=>{globalThis.__measureNight=true;return {...document.body.dataset};});
  await page.waitForFunction(()=>{const s=globalThis.__nightTiming;return !s.extension||(s.queries.length===16&&s.queries.every(q=>s.gl.getQueryParameter(q,s.gl.QUERY_RESULT_AVAILABLE)));},undefined,{timeout:30000});
  const sample=await page.evaluate(()=>{
   globalThis.__measureNight=false;const s=globalThis.__nightTiming,gl=s.gl;
   const milliseconds=s.queries.map(q=>gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);for(const q of s.queries)gl.deleteQuery(q);
   return {milliseconds,disjoint:s.extension?gl.getParameter(s.extension.GPU_DISJOINT_EXT):null,extension:!!s.extension,outputPrograms:s.output.size,after:{...document.body.dataset}};
  });
  const warm=sample.milliseconds.slice(4).sort((a,b)=>a-b),median=warm.length?(warm[5]+warm[6])/2:null;
  const row={label,port,source_revision:label==='original'?'c4fec93':revision,conditions:'Phone tier; all eight residents; hand asset loaded; default title camera; clear midnight; 1024 × 640 viewport; device pixel ratio 1; Chromium with SwiftShader software WebGL2.',method:'GPU timer query begins immediately before the first draw of each rendered frame and ends after the final scene-output draw. It includes shadow, geometry, resolve and output work after the initial clear. Sixteen completed frames are sampled; the first four are discarded. The median uses twelve warm GPU samples. This does not measure physical phone or hardware GPU performance.',before,...sample,medianWarmGpuMs:median,errors};
  results.push(row);console.log(JSON.stringify(row));await context.close();
 }
 await writeFile('review/m3-night-lighting/phone-frame-timing.json',JSON.stringify(results,null,2)+'\n');
} finally {await browser.close();}
