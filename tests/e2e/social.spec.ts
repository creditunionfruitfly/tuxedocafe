import { expect, test } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { STARTUP_TIMEOUT } from './config.ts';

test('Waffles and Pixel meet, make contact and leave even when watched through Waffles’s eyes', async ({ page, isMobile }, info) => {
  await page.addInitScript(() => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => frame(() => cb(Number(document.documentElement.dataset.clock ?? 1000)));
  });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', event => { if (event.type() === 'error') errors.push(event.text()); });
  const advance = async (steps: number) => page.evaluate(async count => {
    const state = document.documentElement.dataset;
    for (let n=0;n<count;n+=5) {
      state.clock = String(Number(state.clock ?? 1000) + Math.min(5,count-n) * 1000 / 30);
      await new Promise(requestAnimationFrame);
    }
    await new Promise(requestAnimationFrame);
  },steps);
  await page.goto('./?flags=lifebreather&tier=' + (isMobile ? 'low' : 'desktop'));
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});
  await page.locator('#start').click(); await page.locator('#welcome-continue').click();await page.locator('#patron-name').fill('River');
  await page.getByRole('button',{name:'Make yourself at home'}).click();
  await page.keyboard.down('ArrowRight'); await page.keyboard.down('ArrowDown');
  await advance(10); await page.keyboard.up('ArrowDown'); await advance(10); await page.keyboard.up('ArrowRight');
  await expect(body).toHaveAttribute('data-encounter',/waffles:pixel:nose:invite/);
  await advance(60);
  await expect(body).toHaveAttribute('data-encounter',/waffles:pixel:nose:approach/);
  await advance(24);
  await expect(body).toHaveAttribute('data-encounter',/waffles:pixel:nose:contact/);
  await page.screenshot({path:info.outputPath('social-contact.png')});
  const {width,height} = page.viewportSize()!, camera = new PerspectiveCamera(61,width/height,.04,60);
  camera.position.set(0,1.6,2.2); camera.rotation.set(-.68,-1.2,0,'YXZ'); camera.updateMatrixWorld();
  const p = new Vector3(1.62,.18,1.44).project(camera);
  const input = isMobile ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse);
  await input((p.x+1)*width/2,(1-p.y)*height/2);
  const center = page.locator('#radial-menu .radial-center');
  await expect(center).toHaveAccessibleName('See through Waffles’s eyes');
  if (isMobile) await center.tap(); else await center.click();
  await advance(15);
  await expect(body).toHaveAttribute('data-cat-view-ready','true',{timeout:20_000});
  await page.screenshot({path:info.outputPath('social-eye.png')});
  await advance(32);
  await expect(body).toHaveAttribute('data-encounter',/waffles:pixel:nose:release/);
  expect(errors).toEqual([]);
});
