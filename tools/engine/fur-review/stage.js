/* global document, location, window */
// QA only: production loading/rendering, fixed rest poses, no simulation ticks.
import { Vector3 } from 'three';
import { createRenderer } from '../../../src/render/renderer.ts';
import { createCafe } from '../../../src/scenes/cafe.ts';
import { loadCast } from '../../../src/cats/resident.ts';
import { createRng } from '../../../src/core/rng.ts';

const canvas = document.querySelector('canvas');
const tier = new URLSearchParams(location.search).get('tier') || 'desktop';
const display = createRenderer(canvas);
display.configure(tier);
const cafe = createCafe(display.renderer);
await cafe.load();
const cast = await loadCast(tier, createRng('cafe'), display.renderer);
const initial = new Map();
const furMaps = new Set();
const chartBuffers = new Set();
for (const cat of cast.residents) {
  cat.render(0);
  initial.set(cat.id, { position: cat.root.position.clone(), rotation: cat.root.rotation.clone() });
  cat.root.traverse(node => {
    if (!node.isMesh) return;
    const chart = node.geometry.getAttribute('_furChart');
    if (chart) chartBuffers.add(chart.array.buffer);
    const material = node.material;
    const previous = material.onBeforeCompile;
    material.onBeforeCompile = function (shader, renderer) {
      previous.call(this, shader, renderer);
      for (const name of ['furCoatMap', 'furFlowMap', 'furStrandMap', 'furPhaseMap']) {
        if (shader.uniforms[name]) furMaps.add(shader.uniforms[name].value);
      }
    };
  });
  cafe.scene.add(cat.root);
}
const directions = {
  front: [0, .05, 1], side: [1, .05, 0], rear: [0, .05, -1], three: [.6, .12, .85],
};
const regions = {
  chest: [0, .23, .15], cheek: [.045, .295, .20],
  flank: [.065, .22, -.04], tail: [0, .15, -.31],
};
const errors = [];
display.renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
  errors.push([
    gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment),
  ].join('\n'));
};

function render(focus = 2.3) {
  cafe.camera.aspect = canvas.clientWidth / canvas.clientHeight;
  cafe.camera.updateProjectionMatrix();
  cafe.updateLighting(...cafe.camera.position.toArray());
  display.renderer.shadowMap.needsUpdate = true;
  display.render(cafe.scene, cafe.camera, focus);
  if (errors.length) throw new Error(errors.join('\n'));
  const glError = display.renderer.getContext().getError();
  if (glError) throw new Error(`WebGL error: ${glError}`);
}

window.draw = ({ id, view = 'side', cards = true, region }) => {
  const cat = cast.residents.find(resident => resident.id === id);
  for (const resident of cast.residents) resident.root.visible = resident === cat;
  cat.root.position.set(.6, 0, -1.5);
  cat.root.rotation.set(0, 0, 0);
  cat.root.updateMatrixWorld(true);
  cat.root.traverse(node => {
    if (node.name === 'duchess_fur') node.visible = cards;
  });
  const target = cat.root.getObjectByName('pelvis').getWorldPosition(new Vector3());
  target.add(new Vector3(0, -.045, .08).multiplyScalar(cat.root.scale.x));
  if (region) {
    target.copy(cat.root.position).add(new Vector3(...regions[region]).multiplyScalar(cat.root.scale.x));
  }
  cafe.camera.fov = region ? 10 : 49;
  // Stay beyond the production optics' .55m focus floor, including kitten builds.
  const distance = Math.max(.65, .70 * cat.root.scale.x);
  cafe.camera.position.copy(target).addScaledVector(new Vector3(...directions[view]).normalize(), distance);
  cafe.camera.lookAt(target);
  render(distance);
  return canvas.toDataURL('image/png').split(',')[1];
};

window.measure = ({ view = 'standard', castMode = 'residents' } = {}) => {
  for (const cat of cast.residents) {
    cat.root.visible = castMode !== 'room';
    cat.root.position.copy(initial.get(cat.id).position);
    cat.root.rotation.copy(initial.get(cat.id).rotation);
  }
  const camera = cafe.camera;
  camera.fov = view === 'wide' ? 70 : 61;
  camera.position.set(...(view === 'wide' ? [0, 4.8, 6.5] : [0, 1.6, 2.2]));
  camera.lookAt(...(view === 'wide' ? [0, 0, -1] : [0, 1.25, -3]));
  render();
  const gl = display.renderer.getContext();
  return {
    ...display.renderer.info.render,
    programs: display.renderer.info.programs.length,
    glError: gl.getError(),
    camera: { position: camera.position.toArray(), fov: camera.fov },
    seed: 'cafe', hand: false,
    residents: cast.residents.map(cat => ({
      id: cat.id, position: cat.root.position.toArray(), rotation: cat.root.rotation.toArray(),
    })),
    diagnostics: { ...document.body.dataset },
    geometryAttributes: [...new Set(cast.residents.flatMap(cat => {
      const attributes = [];
      cat.root.traverse(node => { if (node.isMesh) attributes.push(...Object.keys(node.geometry.attributes)); });
      return attributes;
    }))].sort(),
    memory: {
      chartBytes: [...chartBuffers].reduce((bytes, buffer) => bytes + buffer.byteLength, 0),
      textures: [...furMaps].map(texture => ({
        name: texture.name, width: texture.image?.width, height: texture.image?.height,
        format: texture.format, mips: texture.mipmaps.length,
        dataBytes: texture.image?.data?.byteLength || 0,
        mipBytes: texture.mipmaps.reduce((bytes, mip) => bytes + (mip.data?.byteLength || 0), 0),
      })),
    },
  };
};

// Synchronous GPU completion is deliberate: software-renderer comparison only.
window.timeFrames = (count = 20) => {
  window.measure({ view: 'standard', castMode: 'residents' });
  const gl = display.renderer.getContext();
  const samples = [];
  const pixel = new Uint8Array(4);
  for (let frame = 0; frame < count + 5; frame++) {
    gl.finish();
    const start = performance.now();
    render();
    gl.finish();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (frame >= 5) samples.push(performance.now() - start);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    samples, median: sorted[Math.floor(sorted.length / 2)],
    p95: sorted[Math.floor(sorted.length * .95)], glError: gl.getError(),
  };
};
window.ready = true;
