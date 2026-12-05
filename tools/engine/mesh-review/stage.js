/* global document, location, window */
// Development-only page loaded by capture.mjs. All lights, builds, materials,
// joint bindings, tier selection and postprocessing come from the café runtime.
import { AnimationMixer, CanvasTexture, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createRenderer } from '../../../src/render/renderer.ts';
import { createCafe } from '../../../src/scenes/cafe.ts';
import { loadCast } from '../../../src/cats/resident.ts';
import { createRng } from '../../../src/core/rng.ts';
import { assetUrl } from '../../../src/core/assets.ts';

function checkerMaterial() {
  const chart = document.createElement('canvas');
  chart.width = chart.height = 512;
  const context = chart.getContext('2d');
  for (let x = 0; x < 32; x++) {
    for (let y = 0; y < 32; y++) {
      context.fillStyle = (x + y) % 2 ? '#f6e5bc' : '#354556';
      context.fillRect(x * 16, y * 16, 16, 16);
      context.fillStyle = '#fd6752';
      context.fillRect(x * 16, y * 16, 16, 1);
      context.fillStyle = '#68c1ce';
      context.fillRect(x * 16, y * 16, 1, 16);
    }
  }
  const map = new CanvasTexture(chart);
  map.flipY = false;
  return new MeshStandardMaterial({ map, roughness: .85 });
}

const canvas = document.querySelector('canvas');
const tier = new URLSearchParams(location.search).get('tier') || 'desktop';
const display = createRenderer(canvas);
display.configure(tier);
const cafe = createCafe(display.renderer);
await cafe.load();
const cast = await loadCast(tier, createRng('mesh-review'), display.renderer);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const { animations } = await loader.loadAsync(assetUrl('art/cats/cat_anims.glb'));
const clips = new Map(animations.map(clip => [clip.name, clip]));
const materials = {
  clay: new MeshStandardMaterial({ color: 0xaaa79e, roughness: .85 }),
  wire: new MeshStandardMaterial({ color: 0x595958, wireframe: true }),
  grid: checkerMaterial(),
};
const originals = new Map();
const mixers = new Map();
const rest = new Map();
for (const { id, root } of cast.residents) {
  root.visible = false;
  cafe.scene.add(root);
  root.position.set(.6, 0, -1.5);
  root.rotation.set(0, 0, 0);
  mixers.set(id, new AnimationMixer(root));
  root.traverse(node => {
    if (node.isBone) rest.set(node, {
      position: node.position.clone(), scale: node.scale.clone(), orientation: node.quaternion.clone(),
    });
    if (node instanceof Mesh) {
      originals.set(node, node.material);
      if (node.name === 'duchess_fur') node.visible = false;
    }
  });
}

function restoreRest(root) {
  root.traverse(node => {
    const original = rest.get(node);
    if (!original) return;
    if (node.position.distanceTo(original.position) > 1e-6 ||
        node.scale.distanceTo(original.scale) > 1e-6 ||
        Math.abs(Math.abs(node.quaternion.dot(original.orientation)) - 1) > 1e-5) {
      throw new Error('Mixer did not restore resident rest transform: ' + node.name);
    }
  });
}

function sample(mixer, name, phase, weight) {
  const clip = clips.get(name);
  if (!clip) throw new Error('Missing authored clip ' + name);
  const action = mixer.clipAction(clip);
  action.reset().play();
  action.time = phase * clip.duration;
  action.setEffectiveWeight(weight);
}

const directions = {
  front: [0, .05, 1], side: [1, .05, 0], rear: [.65, .16, -.8], three: [.6, .12, .85],
};
function frame(root, view, distance, headLocal) {
  const close = view.startsWith('muzzle-');
  const angle = close ? view.slice(7) : view;
  const target = new Vector3();
  if (close) {
    const head = root.getObjectByName('head');
    head.getWorldPosition(target);
    target.add(new Vector3(0, -.009, .070).multiplyScalar(root.scale.x)
      .applyQuaternion(head.getWorldQuaternion(new Quaternion())));
  } else {
    root.getObjectByName('pelvis').getWorldPosition(target);
    target.add(new Vector3(0, -.045, .08).multiplyScalar(root.scale.x));
  }
  const zoom = distance ?? (close ? .145 : .70) * root.scale.x;
  const camera = cafe.camera;
  const sight = new Vector3(...directions[angle]).normalize();
  if (headLocal) sight.applyQuaternion(root.getObjectByName('head').getWorldQuaternion(new Quaternion()));
  camera.position.copy(target).addScaledVector(sight, zoom);
  camera.fov = close ? 39 : 49;
  camera.aspect = canvas.clientWidth / canvas.clientHeight;
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  cafe.updateLighting(.6, .28, -1.5);
  display.render(cafe.scene, camera, zoom);
}

window.draw = ({ id = 'mochi', pose = 'rest', phase = 0, view = 'side', mode = 'coat', distance, blend, headLocal = false, morphs }) => {
  const resident = cast.residents.find(cat => cat.id === id);
  const { root } = resident;
  const mixer = mixers.get(id);
  for (const cat of cast.residents) cat.root.visible = cat === resident;
  mixer.stopAllAction();
  if (pose === 'rest') restoreRest(root);
  else {
    sample(mixer, pose, phase, blend ? 1 - blend.weight : 1);
    if (blend) sample(mixer, blend.pose, blend.phase, blend.weight);
  }
  mixer.update(0);
  root.position.y = headLocal ? .45 : 0;
  root.updateMatrixWorld(true);
  const overrides = [];
  root.traverse(node => {
    if (node instanceof Mesh) node.material = materials[mode] ?? originals.get(node);
    if (!morphs || !node.morphTargetInfluences) return;
    for (const [name, value] of Object.entries(morphs)) {
      const index = node.morphTargetDictionary[name];
      if (index === undefined) continue;
      overrides.push([node, index, node.morphTargetInfluences[index]]);
      node.morphTargetInfluences[index] = value;
    }
  });
  if (morphs && !overrides.length) throw new Error('No matching resident morph targets');
  frame(root, view, distance, headLocal);
  const picture = canvas.toDataURL('image/jpeg', .90).split(',')[1];
  for (const [node, index, previous] of overrides) node.morphTargetInfluences[index] = previous;
  return picture;
};
window.meshReview = { cafe, display, cast, originals, mixers };
window.ready = true;
