import type { BuildInfo } from '../core/build-info.ts';
import { siteUrl } from '../core/assets.ts';

export function installGame(info: BuildInfo): void {
  if (!import.meta.env.PROD || !document.querySelector('link[rel="manifest"]') ||
      !('serviceWorker' in navigator) || info.channel === 'native' || info.channel === 'itch') return;
  const section = document.createElement('section');
  section.innerHTML = `<strong>Play offline</strong>
    <p role="status">Preparing after the café opens…</p>
    <button class="icon-button" type="button" hidden>Retry download</button>
    <button class="icon-button" type="button" hidden>Install Tuxedo Café</button>
    <p>On iPhone or iPad, open in Safari and choose Share → Add to Home Screen. Elsewhere, use Install in your browser menu. Play in landscape.</p>`;
  document.querySelector('#about')?.before(section);
  const status = section.querySelector('p')!;
  const retry = section.querySelector('button')!;
  const install = section.querySelectorAll('button')[1]!;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    install.hidden = false;
    install.onclick = () => {
      install.hidden = true;
      void (event as Event & {prompt():Promise<void>}).prompt();
    };
  });
  const show = (state: string) => {
    retry.hidden = state === 'ready' || state === 'loading';
    status.textContent = state === 'ready' ? 'Ready to play offline.' :
      state === 'loading' ? 'Saving the whole café for offline play…' :
      state === 'storage' ? 'Storage is full. Free some space, then retry.' :
      'Offline download paused. You can keep playing online.';
  };
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.data?.cafeOffline) show(event.data.cafeOffline);
  });
  async function start() {
    show('loading');
    try {
      const registration = await navigator.serviceWorker.register(siteUrl('sw.js'), { updateViaCache:'none' });
      if (registration.active && !registration.installing && !registration.waiting) {
        registration.active.postMessage('check-offline');
        registration.addEventListener('updatefound', () => show('loading'));
        if (navigator.onLine) await registration.update();
      }
    } catch { if (!navigator.serviceWorker.controller) show('paused'); }
  }
  retry.onclick = () => void start();
  window.addEventListener('online', () => { if (!retry.hidden) void start(); });
  const ready = () => {
    if (document.body.dataset.ready !== 'true') return;
    observer.disconnect();
    void start();
  };
  const observer = new MutationObserver(ready);
  observer.observe(document.body, { attributes:true, attributeFilter:['data-ready'] });
  ready();
}
