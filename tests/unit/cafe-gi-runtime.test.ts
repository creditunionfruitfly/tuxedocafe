import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoxGeometry, DataUtils, Group, HalfFloatType, Mesh, MeshStandardMaterial } from 'three';
import { createCafeGi } from '../../src/render/gi/cafe-gi.ts';
import { CAFE_GI_GRID, type GiLight } from '../../src/render/gi/transport.ts';
const light: GiLight = { skyTop: [1, 1, 1], skyHorizon: [1, 1, 1], skyGround: [0, 0, 0], direction: [0, 1, 0], color: [1, 1, 1], intensity: 1 };
class FakeWorker {
  static current: FakeWorker;
  onmessage?: (message: MessageEvent) => void;
  onerror?: (error: ErrorEvent) => void;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() { FakeWorker.current = this; }
  respond(id: number) {
    const count = CAFE_GI_GRID.size.reduce((a, b) => a * b, 1);
    this.onmessage?.({ data: { id, coefficients: new Float32Array(count * 16).fill(1), exteriorCoefficients: new Float32Array(count * 16).fill(2), milliseconds: 20 } } as MessageEvent);
  }
}
afterEach(() => vi.unstubAllGlobals());
describe('café GI worker lifetime', () => {
  it('coalesces pending light updates, rejects stale replies and restores materials', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const root = new Group(), original = new MeshStandardMaterial(), mesh = new Mesh(new BoxGeometry(), original); root.add(mesh);
    const gi = createCafeGi(root, light), worker = FakeWorker.current;
    const clone = mesh.material, disposed = vi.spyOn(clone, 'dispose');
    expect(clone).not.toBe(original);
    gi.setLight({ ...light, intensity: 2 }); gi.setLight({ ...light, intensity: 3 });
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    worker.respond(1); await gi.ready;
    expect(gi.status.updates).toBe(1);
    expect(worker.postMessage).toHaveBeenCalledTimes(2);
    expect(worker.postMessage.mock.calls[1]![0].light.intensity).toBe(3);
    worker.respond(1); expect(gi.status.updates).toBe(1);
    worker.respond(2); expect(gi.status.updates).toBe(2);
    // Execute the composed compile hook to inspect texture format without a GL context.
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <worldpos_vertex>', fragmentShader: '#include <common>\n#include <lights_fragment_maps>' };
    clone.onBeforeCompile(shader as never, {} as never);
    expect((shader.uniforms as Record<string, { value: { type: number; image: { data: unknown } } }>).cafeGi0?.value.type).toBe(HalfFloatType);
    expect((shader.uniforms as Record<string, { value: { image: { data: unknown } } }>).cafeGi0?.value.image.data).toBeInstanceOf(Uint16Array);
    const data = (shader.uniforms as Record<string, { value: { image: { data: Uint16Array } } }>).cafeGi0!.value.image.data;
    const count = CAFE_GI_GRID.size.reduce((a, b) => a * b, 1);
    expect(data).toHaveLength(count * 8);
    expect(DataUtils.fromHalfFloat(data[7 * 4]!)).toBe(1); // floor below window retains indoor field
    const windowProbe = 7 + CAFE_GI_GRID.size[0] * 2;
    expect(DataUtils.fromHalfFloat(data[windowProbe * 4]!)).toBe(2); // continuous aperture
    expect(DataUtils.fromHalfFloat(data[CAFE_GI_GRID.size[0] * CAFE_GI_GRID.size[1] * 4]!)).toBe(1);
    expect(DataUtils.fromHalfFloat(data[count * 4]!)).toBe(2);
    expect(shader.fragmentShader.match(/texture\(cafeGi/g)).toHaveLength(4);
    expect(shader.fragmentShader).toContain('p.z * 0.5 + (indoor ? 0.0 : 0.5)');
    expect(shader.fragmentShader).toContain('position.x < -0.15 && position.z > -6.58');
    expect(shader.fragmentShader).toContain('position.z > -4.94 || behindBar');
    gi.dispose(); gi.dispose(); gi.setLight(light);
    expect(mesh.material).toBe(original); expect(disposed).toHaveBeenCalledTimes(1); expect(worker.terminate).toHaveBeenCalledTimes(1); expect(gi.status.state).toBe('disposed');
  });
  it('lights a streamed coat on the same resident mesh without stacking shader hooks', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const room = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    const gi = createCafeGi(room, light);
    FakeWorker.current.respond(1); await gi.ready;
    const cat = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    gi.attach(cat);
    const coat = cat.material.clone();
    coat.onBeforeCompile = vi.fn();
    coat.customProgramCacheKey = () => 'detailed-coat';
    cat.material = coat;
    gi.attach(cat);
    const lit = cat.material;
    gi.attach(cat);
    expect(cat.material).toBe(lit);
    expect(lit.customProgramCacheKey()).toContain('detailed-coat');
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <worldpos_vertex>', fragmentShader: '#include <common>\n#include <lights_fragment_maps>' };
    lit.onBeforeCompile(shader as never, {} as never);
    expect(coat.onBeforeCompile).toHaveBeenCalledTimes(1);
    expect(shader.uniforms).toHaveProperty('cafeGi0');
    expect(shader.fragmentShader.match(/texture\(cafeGi/g)).toHaveLength(4);
    gi.dispose();
    expect(cat.material).toBe(coat);
  });
  it('reports worker failures, rejects readiness and can release attached materials', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const root = new Group(), original = new MeshStandardMaterial(), mesh = new Mesh(new BoxGeometry(), original); root.add(mesh);
    const update = vi.fn(), gi = createCafeGi(root, light, update), worker = FakeWorker.current;
    worker.onerror?.({ message: 'worker unavailable' } as ErrorEvent);
    await expect(gi.ready).rejects.toThrow('worker unavailable');
    expect(gi.status.state).toBe('error'); expect(update).toHaveBeenCalled();
    gi.setLight(light); expect(worker.postMessage).toHaveBeenCalledTimes(1);
    gi.dispose(); expect(mesh.material).toBe(original);
  });
});
