import { afterEach, expect, it, vi } from 'vitest';
import { EventBus } from '../../src/core/events.ts';
import { DEFAULT_SETTINGS } from '../../src/input/settings.ts';
import { mountCatCaptions } from '../../src/ui/cat-captions.ts';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('captions sound starts without audio, ignores loop gain changes and respects settings', () => {
  vi.useFakeTimers();
  const display = { hidden: true, textContent: '' }, bus = new EventBus();
  vi.stubGlobal('document', { querySelector: () => display });
  vi.stubGlobal('window', globalThis);
  const reset = mountCatCaptions(bus, true);
  const pulse = { id: 'mochi', event: 'cat.purr.soft', gain: .3, stop: false };
  bus.emit('cat:sound', pulse);
  expect(display).toEqual({ hidden: false, textContent: 'Mochi · Soft purring' });
  vi.advanceTimersByTime(4000);
  bus.emit('cat:sound', { ...pulse, gain: 1 });
  expect(display.hidden).toBe(true);
  bus.emit('cat:sound', { ...pulse, stop: true });
  bus.emit('cat:sound', pulse);
  expect(display.hidden).toBe(false);
  bus.emit('settings', { ...DEFAULT_SETTINGS, captions: false });
  bus.emit('cat:sound', { ...pulse, event: 'cat.greet' });
  expect(display.hidden).toBe(true);
  bus.emit('settings', DEFAULT_SETTINGS);
  bus.emit('cat:sound', { ...pulse, id: 'clementine', event: 'cat.clementine.mew' });
  expect(display.textContent).toBe('Clementine mews');
  reset();
  expect(display.hidden).toBe(true);
});
