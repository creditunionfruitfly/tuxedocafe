import { AmbientLight, Color, DirectionalLight, PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';
import { loadCast } from '../../src/cats/resident.ts';
import { createRng } from '../../src/core/rng.ts';

/** Fixed, head-local lookdev shots. Restore only the inset for the control image. */
export async function portraits() {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setSize(320, 260);
  const cast = await loadCast('desktop', createRng('eye-inset'), renderer);
  const scene = new Scene(), camera = new PerspectiveCamera(26, 320 / 260, .005, 2);
  scene.background = new Color(0x82919b);
  const key = new DirectionalLight(0xfff4e6, 2.1);
  key.position.set(3, 4, 5);
  scene.add(key, new AmbientLight(0xffffff, 1.55));
  const sheet = document.createElement('canvas');
  sheet.width = 1280;
  sheet.height = 288 * cast.residents.length;
  const ctx = sheet.getContext('2d')!;
  ctx.fillStyle = '#17212c';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = 'white';
  ctx.font = '16px sans-serif';
  const rows = [];
  for (const [row, cat] of cast.residents.entries()) {
    const head = cat.root.getObjectByName('head')!;
    const eyes = ['eye_L', 'eye_R'].map(name => head.getObjectByName(name)!);
    const restZ = .0535 - (cat.id === 'clementine' ? .0017 : 0);
    const depths = eyes.map(eye => eye.position.z);
    scene.add(cat.root);
    const pov = new Vector3(), rotation = new Quaternion();
    cat.eyes(pov, rotation);
    // Luxe pulls the POV back half of each resident's maxilla correction.
    const clearanceMm: Record<string, number> = {mochi:20.5,waffles:20,pepper:21,biscuit:20,
      clementine:19.5,juniper:21.5,pixel:19.5,duchess:21};
    const error = head.worldToLocal(pov).distanceTo(new Vector3(0, .0215, restZ + clearanceMm[cat.id]! / 1000));
    const target = head.localToWorld(new Vector3(0, .019, .04));
    const stats = [];
    for (const [col, angle] of [0, 0, .72, .72].entries()) {
      eyes.forEach((eye, i) => { eye.position.z = col % 2 ? depths[i]! : restZ; });
      camera.position.copy(target).addScaledVector(new Vector3(Math.sin(angle), .025, Math.cos(angle)), .255 * cat.root.scale.x);
      camera.lookAt(target);
      renderer.render(scene, camera);
      const { calls, triangles } = renderer.info.render;
      stats.push({ calls, triangles });
      ctx.fillText(cat.name + (col % 2 ? '   /   After' : '   /   Before'), col * 320 + 10, row * 288 + 20);
      ctx.drawImage(renderer.domElement, col * 320, row * 288 + 28);
    }
    rows.push({ id: cat.id, error, inset: depths.map(z => (restZ - z) * 1000), stats });
    scene.remove(cat.root);
  }
  cast.dispose();
  renderer.dispose();
  return { rows, image: sheet.toDataURL('image/jpeg', .93) };
}
