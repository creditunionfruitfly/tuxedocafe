import { AnimationMixer, LoopOnce, Group, Mesh, MeshStandardMaterial, SphereGeometry, type AnimationClip, type AnimationAction, type Object3D, type PerspectiveCamera, type Vector3, type Quaternion } from 'three';
import { Arm } from './arm.ts';
import type { ContactPath } from './contact.ts';

export type Hand = ReturnType<typeof createHand>;
export function createHand(camera: PerspectiveCamera) {
  const group = new Group(); camera.add(group); group.visible = false;
  const geometry = new SphereGeometry(.06, 12, 8), skinMaterial = new MeshStandardMaterial({ color: '#c08b68' }), sleeveMaterial = new MeshStandardMaterial({ color: '#659a8f' });
  const palm = new Mesh(geometry, skinMaterial); palm.scale.set(1, .4, 1.35); group.add(palm);
  let model: Object3D | null = null, mixer: AnimationMixer | null = null, pose = '', touch = '', arm: Arm | undefined;
  const actions = new Map<string, AnimationAction>();
  function setPose(next: string): void {
    if (next === pose) return;
    actions.get(pose)?.fadeOut(.12);
    actions.get(next)?.reset().fadeIn(.12).play();
    pose = next;
  }
  function rest(left: boolean): void {
    group.position.set(left ? -.20 : .20, -.23, -.47);
    group.scale.set(left ? 1.2 : -1.2, 1.2, 1.2);
    group.rotation.set(.06, Math.PI, 0);
  }
  return {
    group, setPose,
    update(playing: boolean, holding: boolean, left = false): void {
      group.visible = playing;
      if (touch && !holding) return;
      rest(left);
      setPose(holding ? 'hand.grab' : 'hand.open');
    },
    reach(path: ContactPath, eye: Vector3, orientation: Quaternion, left: boolean, weight: number): boolean {
      if (!arm) return false;
      rest(left);
      const zone = path.zone;
      touch = zone === 'chin' || zone === 'tailBase' ? 'hand.scratch' :
        zone === 'paws' ? 'hand.point' : zone === 'cheeks' || zone === 'flank' ? 'hand.rub' : 'hand.stroke';
      setPose(touch);
      return arm.solve(group, path, eye, orientation, weight);
    },
    release(): void { if (touch) { touch = ''; arm?.reset(); setPose('hand.open'); } },
    customize(skin: string, sleeve: string): void {
      skinMaterial.color.set(skin); sleeveMaterial.color.set(sleeve);
      model?.traverse(node => {
        if (!(node instanceof Mesh)) return;
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          if (material instanceof MeshStandardMaterial && (material.name === 'skin' || material.name === 'sleeve'))
            material.color.set(material.name === 'sleeve' ? sleeve : skin);
        }
      });
    },
    setModel(value: Object3D, clips: readonly AnimationClip[]): void {
      model = value; group.remove(palm); group.add(value); mixer = new AnimationMixer(value);
      if (value.getObjectByName('upper_arm')) arm = new Arm(value);
      for (const clip of clips) {
        const action = mixer.clipAction(clip); action.setLoop(LoopOnce, 1); action.clampWhenFinished = true;
        actions.set(clip.name, action);
      }
      pose = '';
    },
    step(dt: number): void { arm?.relax(); mixer?.update(dt); },
    dispose(): void {
      if (model) mixer?.uncacheRoot(model);
      geometry.dispose(); skinMaterial.dispose(); sleeveMaterial.dispose();
    },
  };
}
