import { Frustum, Matrix4, Mesh, MeshStandardMaterial, SkinnedMesh, Sphere, Vector3, type Object3D, type PerspectiveCamera, type WebGLRenderer } from 'three';
import { TIER_CONFIG, type Tier } from '../core/tiers.ts';
import { applyResidentTextures, loadResidentTextures, type ResidentTextures } from './surfaces.ts';
import type { Resident } from './resident.ts';

type Owned = Set<{ dispose(): void }>;
/** Two skinned draws on the original skeleton. Never replace joints, socket
 * transforms, mixer bindings or the root used by the brain and cat camera. */
function distantSkin(cat: Resident, source: Object3D | undefined, maps: ResidentTextures, owned: Owned) {
  const close: Mesh[] = [], far: SkinnedMesh[] = [];
  cat.root.traverse(node => { if (node instanceof Mesh) close.push(node); });
  const body = close.find((mesh): mesh is SkinnedMesh => mesh instanceof SkinnedMesh && (mesh.material as MeshStandardMaterial).name === 'cat_fur')!;
  const morphs: { from: number; to: number; mesh: SkinnedMesh }[] = [];
  source?.traverse(node => {
    if (!(node instanceof SkinnedMesh)) return;
    const copy = node.clone(false);
    copy.bind(body.skeleton, body.bindMatrix);
    copy.material = (node.material as MeshStandardMaterial).clone();
    applyResidentTextures(copy, copy.material, maps, cat.id);
    // Coat binding identifies the batched irises by the original archive name.
    copy.name = 'far_' + node.name;
    copy.frustumCulled = false;
    owned.add(copy.material); owned.add(copy.geometry); owned.add(node.material);
    for (const [key,to] of Object.entries(copy.morphTargetDictionary ?? {})) {
      const from = body.morphTargetDictionary?.[key];
      if (from !== undefined) morphs.push({ from, to, mesh: copy });
    }
    copy.visible = false;
    body.parent!.add(copy); far.push(copy);
  });
  return { cat, close, far, morphs, body, distance: 0, visible: true, detail: false, near: false };
}

export function castDetail(cats: Resident[], source: Object3D | undefined, maps: ResidentTextures[], owned: Owned, tier: Tier, renderer: WebGLRenderer) {
  const entries = cats.map((cat, i) => distantSkin(cat,source,maps[i]!,owned));
  const projection = new Matrix4(), frustum = new Frustum(), bounds = new Sphere(new Vector3(),.84);
  let loading = false, disposed = false;
  return {
    dispose() { disposed = true; },
    view(camera: PerspectiveCamera, light: (root: Object3D) => void, stream: boolean, activeTier = tier, focused?: Resident | null) {
      const downshift = activeTier === 'low' && tier !== 'low';
      const maxNear = downshift ? 0 : activeTier === 'ultra' ? 8 : TIER_CONFIG[activeTier].desktop ? 3 : 1;
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      const travelling=focused?.brain.walk?.outside;
      for (const item of entries) {
        if(travelling&&item.cat!==focused){
          item.visible=false;item.distance=Infinity;continue;
        }
        const root = item.cat.root;
        bounds.center.copy(root.position); bounds.center.y += .2;
        item.visible = root.visible && frustum.intersectsSphere(bounds);
        item.distance = item.visible ? bounds.center.distanceTo(camera.position) : Infinity;
        if (item.visible && item.cat === focused) item.distance = -1;
        else if (item.near) item.distance -= .18;
      }
      entries.sort((a,b) => a.distance - b.distance);
      // The fitting camera stays close to one coat. Let background residents
      // keep moving on the distant rig and defer their optional texture uploads.
      const fitting = focused?.brain.walk?.phase === 'fitting';
      let slots = fitting ? Math.min(maxNear, 1) : maxNear;
      for (const item of entries) {
        const { cat, close, far, morphs, body } = item;
        const near = item.near = item.visible && (tier === 'ultra' || item.distance < 2.8) && slots-- > 0;
        cat.root.userData.distant = !near;
        for (const mesh of close) mesh.visible = item.visible && (near || far.length === 0);
        for (const mesh of far) mesh.visible = item.visible && !near;
        if (!near && item.visible) for (const m of morphs) m.mesh.morphTargetInfluences![m.to] = body.morphTargetInfluences![m.from]!;
        if (!stream || !near || loading || item.detail) continue;
        // Serialize optional KTX2 work. A decode failure leaves the painted coat intact.
        item.detail = loading = true;
        void loadResidentTextures([cat.id],tier,renderer).then(([textures]) => {
          if (!textures) return;
          for (const t of Object.values(textures)) if (t) { if (disposed) t.dispose(); else owned.add(t); }
          if (disposed) return;
          for (const mesh of close) {
            if (!(mesh.material instanceof MeshStandardMaterial) || mesh.name === 'duchess_fur') continue;
            const old = mesh.material, next = old.clone();
            applyResidentTextures(mesh, next, textures, cat.id);
            mesh.material = next; owned.add(next); old.dispose(); owned.delete(old);
          }
          light(cat.root);
        }).catch(() => {}).finally(() => { loading = false; });
      }
    },
  };
}
