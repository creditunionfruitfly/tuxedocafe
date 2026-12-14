import { expect, it, vi } from 'vitest';
import { Scene, TextureLoader, Texture } from 'three';
import { windowRow } from '../../src/render/window-row.ts';
import { sampleDaylight } from '../../src/render/daylight.ts';

vi.mock('../../src/core/assets.ts', () => ({ optionalAssetUrl: () => 'linden-skyline.jpg' }));

it('keeps a late skyline download out of a disposed room', () => {
  const scene = new Scene(), texture = new Texture<HTMLImageElement>();
  let finish: (() => void) | undefined;
  const loader = vi.spyOn(TextureLoader.prototype, 'load').mockImplementation((_, onLoad) => {
    finish = () => onLoad?.(texture);
    return texture;
  });
  try {
    const row = windowRow(scene)!;
    expect(scene.children).toHaveLength(1);
    row.update(sampleDaylight(new Date(0), .5, 0));
    row.dispose(); finish!();
    expect(scene.children).toHaveLength(0);
  } finally { loader.mockRestore(); }
});
