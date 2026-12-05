import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClampToEdgeWrapping, FloatType, NoColorSpace, RepeatWrapping, RGFormat, Texture } from 'three';
import { loadFurMaps } from '../../src/cats/fur-maps.ts';

const shipped = vi.hoisted(() => new Set<string>());
vi.mock('../../src/core/assets.ts', () => ({
  optionalAssetUrl: (path: string) => shipped.has(path) ? path : undefined,
}));

const prefix = 'art/cats/textures/mochi/';
const ship = (...names: string[]) => names.forEach(name => shipped.add(prefix + name));
const reader = () => ({ loadAsync: vi.fn(async (url: string) => {
  const texture = new Texture();
  texture.name = url;
  return texture;
}) });
beforeEach(() => {
  shipped.clear();
  ship('phase-lod1.bin');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Float32Array([.01, -.02, .025, .05]).buffer)));
});
afterEach(() => vi.unstubAllGlobals());

describe('optional resident fur maps', () => {
  it('prefers the compressed set, keeps data linear and tiles only the strand texture', async () => {
    ship('flow-1024.ktx2', 'strand-256.ktx2', 'coat-1024.ktx2', 'coat.png');
    const ktx = reader(), images = reader();
    const maps = await loadFurMaps('mochi', 'lod1', ktx, images);
    expect(ktx.loadAsync).toHaveBeenCalledTimes(3);
    expect(images.loadAsync).not.toHaveBeenCalled();
    expect(maps?.strand.wrapS).toBe(RepeatWrapping);
    expect(maps?.strand.wrapT).toBe(RepeatWrapping);
    expect(maps?.coat.wrapS).toBe(ClampToEdgeWrapping);
    expect(maps?.phase?.format).toBe(RGFormat);
    expect(maps?.phase?.type).toBe(FloatType);
    expect(maps?.phase?.userData.vertexCount).toBe(2);
    expect(fetch).toHaveBeenCalledWith(prefix + 'phase-lod1.bin');
    for (const map of Object.values(maps!)) {
      expect(map.colorSpace).toBe(NoColorSpace);
      expect(map.flipY).toBe(false);
    }
  });

  it('can use an uncompressed set or recover one failed compressed member', async () => {
    ship('flow-1024.jpg', 'strand.png', 'coat.png');
    const images = reader();
    expect(await loadFurMaps('mochi', 'lod1', undefined, images)).toBeDefined();
    expect(images.loadAsync.mock.calls.flat().sort()).toEqual(
      ['coat.png', 'flow-1024.jpg', 'strand.png'].map(name => prefix + name));

    ship('flow-1024.ktx2', 'strand-256.ktx2', 'coat-1024.ktx2');
    const ktx = reader();
    ktx.loadAsync.mockImplementationOnce(async () => { throw new Error('Unsupported flow format'); });
    images.loadAsync.mockClear();
    expect(await loadFurMaps('mochi', 'lod1', ktx, images)).toBeDefined();
    expect(images.loadAsync.mock.calls).toEqual([[prefix + 'flow-1024.jpg']]);
  });

  it('makes no requests for an incomplete set and releases partial loads on decode failure', async () => {
    ship('flow-1024.ktx2', 'coat-1024.ktx2');
    const images = reader(), ktx = reader();
    expect(await loadFurMaps('mochi', 'lod1', ktx, images)).toBeUndefined();
    expect(ktx.loadAsync).not.toHaveBeenCalled();
    ship('strand-256.ktx2');
    const flow = new Texture(), coat = new Texture();
    const disposeFlow = vi.spyOn(flow, 'dispose'), disposeCoat = vi.spyOn(coat, 'dispose');
    ktx.loadAsync.mockResolvedValueOnce(flow).mockRejectedValueOnce(new Error('Cannot transcode')).mockResolvedValueOnce(coat);
    expect(await loadFurMaps('mochi', 'lod1', ktx, images)).toBeUndefined();
    expect(disposeFlow).toHaveBeenCalledOnce();
    expect(disposeCoat).toHaveBeenCalledOnce();
  });

  it('keeps the original finish when coordinates are unavailable or corrupt', async () => {
    ship('flow-1024.ktx2', 'strand-256.ktx2', 'coat-1024.ktx2');
    const ktx = reader(), images = reader();
    expect(await loadFurMaps('mochi', 'lod2', ktx, images)).toBeUndefined();
    expect(ktx.loadAsync).not.toHaveBeenCalled();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Float32Array([Infinity, 0]).buffer)));
    expect(await loadFurMaps('mochi', 'lod1', ktx, images)).toBeUndefined();
  });
});
