import type { EventBus } from '../core/events.ts';
import type { RadialItem } from '../interaction/closeup.ts';

import { pieAngle } from './hover-menu.ts';

/** The same round controls serve close-up cats and actions at a scene hit. */
export function mountRadialMenu(bus: EventBus, toggle: () => boolean): { readonly open: boolean; select(index: number): void } {
  const element = document.querySelector<HTMLElement>('#radial-menu')!;
  let items: readonly RadialItem[] = [], held = '', target = '';
  const release = (): void => {
    if (!held) return;
    const id = held; held = '';
    element.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
    bus.emit('radial:hold', { id, down: false });
  };
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', release);
  window.addEventListener('keyup', event => {
    if (!toggle() && items[Number(event.key) - 1]?.id === held) release();
  });
  bus.on('session', state => { if (!state.playing) release(); });
  const press = (item: RadialItem): void => {
    if (target) {
      if (item.id === 'cancel') bus.emit('radial', null);
      else bus.emit('action', { target, action: item.label });
      return;
    }
    if (item.disabled) { bus.emit('notice', { text: item.hold ? `Wait until they offer that spot.` : `${item.label} is coming in a later update.` }); return; }
    if (!item.hold) { release(); bus.emit('radial:select', { id: item.id }); return; }
    const was = held; release();
    if (!toggle() || was !== item.id) { held = item.id;
      element.querySelector(`[data-id="${item.id}"]`)?.setAttribute('aria-pressed', 'true');
      bus.emit('radial:hold', { id: item.id, down: true }); }
  };
  bus.on('radial', value => {
    release(); element.replaceChildren(); element.hidden = !value; items = value?.items ?? [];
    target = value?.anchor?.target ?? '';
    if (value?.anchor) {
      element.dataset.target = target;
      element.style.setProperty('--hit-x', value.anchor.x + 'px');
      element.style.setProperty('--hit-y', value.anchor.y + 'px');
    } else delete element.dataset.target;
    if (!value) return;
    element.setAttribute('aria-label', value.title);
    const title = document.createElement(value.center ? 'button' : 'strong'); title.textContent = value.title; element.append(title);
    if (title instanceof HTMLButtonElement) {
      title.type = 'button'; title.className = 'radial-center'; title.dataset.id = 'cat-view';
      title.setAttribute('aria-label', `See through ${value.title}’s eyes`);
      const label = document.createElement('small'); label.textContent = 'Cat mode'; title.append(label);
      title.onclick = () => press({ id: 'cat-view', label: 'Cat mode' });
    }
    items.forEach((item, index) => {
      const button = document.createElement('button'), angle = pieAngle(index, items.length, !!target);
      button.type = 'button'; button.textContent = item.label; button.disabled = false; button.dataset.id = item.id;
      if (item.disabled) button.classList.add('soon');
      if (item.hold) { button.setAttribute('aria-pressed', 'false'); button.setAttribute('aria-disabled', String(!!item.disabled)); }
      button.style.setProperty('--x', `${Math.cos(angle)}`); button.style.setProperty('--y', `${Math.sin(angle)}`);
      button.title = `${index + 1}`;
      if (index < 4) button.setAttribute('aria-keyshortcuts', String(index + 1));
      if (target) {
        // A long press may reveal a control beneath the opening finger.
        let pressed = false;
        button.onpointerdown = event => { pressed = event.button === 0; };
        button.onpointercancel = () => { pressed = false; };
        button.onclick = event => {
          if (pressed || (event.detail === 0 && !event.pointerType)) press(item);
          pressed = false;
        };
      } else {
        button.onpointerdown = event => { if (event.button === 0) { event.stopPropagation(); press(item); } };
        if (item.hold) {
          button.onkeydown = event => {
            if (event.key !== ' ' && event.key !== 'Enter') return;
            event.preventDefault(); if (!event.repeat) press(item);
          };
          button.onkeyup = event => {
            if (event.key !== ' ' && event.key !== 'Enter') return;
            event.preventDefault(); if (!toggle() && held === item.id) release();
          };
          button.onblur = () => { if (!toggle() && held === item.id) release(); };
        }
        button.onpointercancel = () => { if (held === item.id) release(); };
        button.onpointerup = button.onpointerleave = () => { if (!toggle() && held === item.id) release(); };
        button.onclick = event => { if (event.detail === 0 && (!item.hold || toggle())) press(item); };
      }
      element.append(button);
    });
  });
  return { get open() { return !element.hidden; }, select(index) { const item = items[index]; if (item) press(item); } };
}
