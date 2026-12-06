/* global document */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.LIGHTING_REVIEW_URL ?? 'http://127.0.0.1:4192/tuxedocafe/';
const out = process.env.LIGHTING_REVIEW_OUT ?? '/tmp/m3-lighting-production';
const times = { sunrise: '06:30', noon: '12:00', overcast: '12:00', sunset: '17:30', night: '00:00' };
const requested = process.argv.slice(2);
const scenarios = requested.length ? requested : [
  'ultra-noon', 'ultra-night', 'baked-noon', 'baked-night',
  ...['window', 'outdoor'].flatMap(view => Object.keys(times).map(sky => view + '-' + sky)),
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
try {
  const context = await browser.newContext({ viewport: { width: 1024, height: 640 }, deviceScaleFactor: 1, timezoneId: 'America/New_York' });
  const page = await context.newPage();
  const report = [];
  let errors, requests, failures;
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) failures.push({ url: response.url(), status: response.status() }); });
  page.on('request', request => { if (/cafe-daylight\.(json|png)/.test(request.url())) requests.push(request.url()); });

  for (const scenario of scenarios) {
    const [view, sky] = scenario.split('-');
    if (!Object.hasOwn(times, sky) || !['ultra', 'baked', 'window', 'outdoor'].includes(view)) throw new Error('Unknown review scenario ' + scenario);
    errors = []; requests = []; failures = [];
    const url = new URL(base);
    url.searchParams.set('tier', view === 'baked' ? 'desktop' : 'ultra');
    url.searchParams.set('time', times[sky]);
    url.searchParams.set('weather', sky === 'overcast' ? 'overcast' : 'clear');
    if (view === 'window' || view === 'outdoor') {
      url.searchParams.set('lookdev', 'cafe');
      url.searchParams.set('view', view);
    }
    const start = performance.now();
    await page.goto(url.href);
    await page.waitForFunction(() => document.body.dataset.ready === 'true', undefined, { timeout: 90_000 });
    const readyMs = performance.now() - start;
    const metrics = await page.evaluate(() => ({ ...document.body.dataset }));
    await page.addStyleTag({ content: 'body > :not(canvas) {visibility:hidden!important} body:before,body:after {display:none!important}' });
    await page.screenshot({ path: out + '/' + scenario + '.png' });

    const row = { scenario, url: page.url(), readyMs, startupAndCaptureMs: performance.now() - start, metrics, errors, requests, failures };
    report.push(row);
    console.log(JSON.stringify(row));
    await writeFile(out + '/report-' + scenario + '.json', JSON.stringify(row, null, 2));
    await writeFile(out + '/report.json', JSON.stringify(report, null, 2));
  }
} finally {
  await browser.close();
}
