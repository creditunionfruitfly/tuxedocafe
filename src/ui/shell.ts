import { optionalAssetUrl } from '../core/assets.ts';
import type { EventBus } from '../core/events.ts';
import type { Visit,Profile } from '../save/visit.ts';
import { cleanSettings } from '../input/settings.ts';
import { queryTimeMinutes } from '../render/cafe-clock.ts';
export function mountShell(bus: EventBus,visit: Visit,save:()=>Promise<void>,tranquility=false): void {
  const body=document.body, title=document.querySelector<HTMLElement>('#title-screen')!,creator=document.querySelector<HTMLElement>('#creator')!,hud=document.querySelector<HTMLElement>('#play-hud')!,form=document.querySelector<HTMLFormElement>('#patron-form')!,settings=document.querySelector<HTMLDialogElement>('#settings-dialog')!,settingsForm=document.querySelector<HTMLFormElement>('#settings-form')!;
  let playing=false;
  const setPlaying=(value:boolean):void=>{playing=value;if(value)document.querySelector<HTMLCanvasElement>('#view')?.focus({preventScroll:true});body.dataset.phase=value?'play':'title';title.hidden=value;hud.hidden=!value;creator.hidden=true;bus.emit('session',{playing:value});};
  const welcome = document.querySelector<HTMLDialogElement>('#illustrated-welcome')!;
  const illustration = welcome.querySelector('img')!;
  const next = welcome.querySelector('button')!;
  const showWelcome = (): void => {
    title.hidden = creator.hidden = true;
    body.dataset.phase = 'welcome';
    const url = optionalAssetUrl('art/welcome.webp');
    if (url && !illustration.src) {
      illustration.onload = () => {
        illustration.hidden = false;
        document.querySelector<HTMLElement>('#welcome-fallback')!.hidden = true;
        welcome.style.setProperty('--art', 'url("' + illustration.src + '")');
      };
      illustration.src = url;
    }
    welcome.showModal();
    next.focus();
  };
  const create = ():void => {
    welcome.close();
    creator.hidden = false;
    body.dataset.phase = 'create';
    form.querySelector<HTMLInputElement>('#patron-name')!.focus();
  };
  // Keep the form mounted so Back retains the draft.
  let draftEntry = false;
  next.onclick = () => {
    try { history.pushState({ naming:true }, ''); draftEntry = true; }
    catch { /* Embedded frames may block history. The on-screen Back still works. */ }
    create();
  };
  const back = ():void => {
    if (draftEntry) history.back();
    else showWelcome();
  };
  window.addEventListener('popstate', () => {
    if (visit.profile || !draftEntry) return;
    draftEntry = false;
    showWelcome();
  });
  welcome.oncancel = event => {
    event.preventDefault();
    welcome.close();
    setPlaying(false);
    document.querySelector<HTMLElement>('#start')!.focus();
  };
  creator.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); back(); }
  });
  const start=():void=>{
    if(visit.profile){bus.emit('profile',visit.profile);setPlaying(true);bus.emit('notice',{text:`Welcome back, ${visit.profile.name}. Take your time.`});return;}
    showWelcome();
  };
  document.querySelector<HTMLButtonElement>('#start')!.onclick=start;
  if(visit.profile){document.querySelector('#start')!.textContent='Continue your visit';document.querySelector('#returning')!.textContent=`Your usual spot is waiting, ${visit.profile.name}.`;}
  document.querySelector<HTMLButtonElement>('#creator-back')!.onclick=back;
  form.addEventListener('input',()=>{const data=new FormData(form);const skin=String(data.get('skin'));const sleeve=String(data.get('sleeve'));body.style.setProperty('--hand-skin',skin);body.style.setProperty('--hand-sleeve',sleeve);});
  form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;const data=new FormData(form);const profile:Profile={name:String(data.get('name')).trim().slice(0,24),pronouns:String(data.get('pronouns')),skin:String(data.get('skin')),sleeve:String(data.get('sleeve'))};if(!profile.name)return;visit.profile=profile;void save();bus.emit('profile',profile);setPlaying(true);bus.emit('notice',{text:`Welcome, ${profile.name}. The cats set the pace here.`});});
  const applySettings=():void=>{body.classList.toggle('left-handed',visit.settings.leftHanded);body.classList.toggle('reduced-motion',visit.settings.reducedMotion);bus.emit('settings',visit.settings);};
  for(const [name,value] of Object.entries(visit.settings)){
    const input=settingsForm.elements.namedItem(name);if(input instanceof HTMLInputElement){if(input.type==='checkbox')input.checked=Boolean(value);else input.value=String(value);}else if(input instanceof HTMLSelectElement)input.value=String(value);
  }
  const timeSlider = document.querySelector<HTMLInputElement>('#time-slider')!;
  const timeReadout = document.querySelector<HTMLOutputElement>('#time-readout')!;
  const timeFormatter = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  const timeNow = (): number => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  };
  const formatTime = (minutes: number): string => timeFormatter.format(
    new Date(Date.UTC(2026, 0, 1, Math.floor(minutes / 60), minutes % 60)),
  );
  // The left edge is sunrise (06:00), and the right edge is 05:59.
  const toSlider = (minutes: number): number => (minutes + 1080) % 1440;
  const fromSlider = (position: number): number => (position + 360) % 1440;
  const syncTime = (): void => {
    const fixed = queryTimeMinutes(new URLSearchParams(location.search));
    const chosen = fixed ?? visit.settings.timeMinutes;
    const minutes = chosen ?? timeNow();
    const label = formatTime(minutes);
    timeSlider.value = String(toSlider(minutes));
    timeSlider.setAttribute('aria-valuetext', label);
    timeReadout.textContent = `${label} · ${chosen === null ? 'Device time' : 'Manual time'}`;
  };
  let timeTimer = 0, saveTimer = 0;
  const scheduleTime = (): void => {
    clearTimeout(timeTimer);
    if (!settings.open) return;
    syncTime();
    const now = new Date();
    timeTimer = window.setTimeout(scheduleTime, 60_000 - now.getSeconds() * 1000 - now.getMilliseconds());
  };
  const clearDiagnosticTime = (): void => {
    const url = new URL(location.href);
    if (!url.searchParams.has('time')) return;
    url.searchParams.delete('time');
    history.replaceState(history.state, '', url);
  };
  settingsForm.addEventListener('input', event => {
    if (event.target === timeSlider) {
      visit.settings.timeMinutes = fromSlider(Number(timeSlider.value));
      clearDiagnosticTime();
      syncTime();
      bus.emit('clock:change', undefined);
      clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => { void save(); }, 180);
      return;
    }
    const data=new FormData(settingsForm);Object.assign(visit.settings,cleanSettings({reducedMotion:data.has('reducedMotion'),catMode:data.has('catMode'),leftHanded:data.has('leftHanded'),holdToggle:data.has('holdToggle'),captions:data.has('captions'),holdMs:Number(data.get('holdMs')),tier:String(data.get('tier')),soundfont:data.get('soundfont')==='c64'?'c64':'aero',master:Number(data.get('master')),music:Number(data.get('music')),effects:Number(data.get('effects')),timeMinutes:visit.settings.timeMinutes}));applySettings();void save();
  });
  timeSlider.addEventListener('change', () => {
    clearTimeout(saveTimer);
    void save();
  });
  document.querySelector<HTMLButtonElement>('#time-system')!.onclick = () => {
    clearTimeout(saveTimer);
    visit.settings.timeMinutes = null;
    clearDiagnosticTime();
    syncTime();
    bus.emit('clock:change', undefined);
    void save();
  };
  document.querySelectorAll<HTMLButtonElement>('[data-settings]').forEach(button => {
    button.onclick = () => {
      bus.emit('session', { playing: false });
      settings.showModal();
      scheduleTime();
    };
  });
  document.querySelector<HTMLButtonElement>('#close-settings')!.onclick = () => settings.close();
  settings.addEventListener('close', () => {
    clearTimeout(timeTimer);
    clearTimeout(saveTimer);
    void save();
    bus.emit('session', { playing });
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && settings.open) scheduleTime();
  });
  window.addEventListener('pageshow', () => {
    if (settings.open) scheduleTime();
  });
  document.querySelector<HTMLButtonElement>('#leave')!.onclick=()=>{void save();setPlaying(false);document.querySelector('#start')!.textContent='Continue your visit';};
  document.querySelector<HTMLButtonElement>('#help')!.onclick=()=>{const help=document.querySelector<HTMLElement>('#controls')!;help.hidden=!help.hidden;};
  if(!tranquility){
  bus.on('chore:progress',({progress})=>{const meter=document.querySelector<HTMLProgressElement>('#water-progress')!;meter.hidden=false;meter.value=progress;document.querySelector('#task-copy')!.textContent=progress>=1?'Fresh water! Bring the bowl back to its mat.':`Filling the water bowl · ${Math.round(progress*100)}%`;});
  const completed=():void=>{document.querySelector('#task-copy')!.textContent='Fresh water, happy café. Thank you!';document.querySelector('#chore-card')!.classList.add('complete');document.querySelector<HTMLProgressElement>('#water-progress')!.hidden=true;};
  bus.on('chore:done',()=>{visit.waterDone=true;void save();completed();bus.emit('notice',{text:'Water bowl refreshed. Nicely done!'});});if(visit.waterDone)completed();
  }
  let noticeTimer=0;bus.on('notice',({text})=>{const toast=document.querySelector<HTMLElement>('#notice')!;toast.textContent=text;toast.hidden=false;clearTimeout(noticeTimer);noticeTimer=window.setTimeout(()=>{toast.hidden=true;},6500);});
  applySettings();setPlaying(false);
}
