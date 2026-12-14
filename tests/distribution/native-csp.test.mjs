import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';

test('native security policy allows the Basis workers to complete and unlock entry',async t=>{
  const native = process.env.CAFE_NATIVE_DIST || 'candidate/native';
  const { app:{security:{csp}} } = JSON.parse(readFileSync('src-tauri/tauri.conf.json','utf8'));
  assert.ok(!csp.includes("'unsafe-eval'"));
  const browser = process.env.CAFE_WEBKIT ? await webkit.launch() : await chromium.launch({
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
  });
  t.after(()=>browser.close());
  const page = await browser.newPage();
  const failures=[];
  let worker=false, compressed=false;
  page.on('pageerror',error=>failures.push(error.message));
  page.on('console',message=>{if(message.type()==='error')failures.push(message.text());});
  page.on('worker',()=>{worker=true;});
  await page.route('https://cafe.localhost/**', route=>{
    const file = new URL(route.request().url()).pathname.slice(1) || 'index.html';
    if(file.endsWith('.ktx2'))compressed=true;
    if(file.endsWith('body-1024.jpg'))failures.push('Unexpected image fallback for '+file);
    return route.fulfill({path:join(native,file),headers:{'Content-Security-Policy':csp}});
  });
  await page.goto('https://cafe.localhost/?tier=low');
  await page.locator('body[data-ready=true]').waitFor({timeout:60000});
  assert.equal(await page.locator('#start').isEnabled(),true);
  assert.equal((await page.locator('body').getAttribute('data-cats')).split(',').length,8);
  assert.ok(compressed && worker);
  assert.deepEqual(failures,[]);
});
