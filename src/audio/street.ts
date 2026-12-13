import { Vector3, type Object3D, type PerspectiveCamera } from 'three';
import score from '../../audio/sfx/sidewalk/linden.json' with { type: 'json' };
import street from '../../data/downtown.json' with { type: 'json' };
import { createRng } from '../core/rng.ts';
import type { AudioMixer } from './mixer.ts';

type Car = { node: Object3D };

/** Create on the first successful exit. The café and street share the master bus. */
export function createStreetSound(mixer: AudioMixer) {
  const ctx = mixer.context, effects = ctx.createGain();
  effects.connect(mixer.output);
  const point = new Vector3();
  let volume = 1, muted = false, disposed = false;
  const setLevel = (value: number) => {
    volume = value;
    effects.gain.setTargetAtTime(muted ? 0 : volume ** 2, ctx.currentTime, .018);
  };

  function ring() {
    if (muted || volume === 0) return;
    const now = ctx.currentTime;
    for (const { hz, gain, delay, decay } of score.chime) {
      const tone = ctx.createOscillator(), envelope = ctx.createGain(), time = now + delay;
      tone.frequency.value = hz;
      envelope.gain.setValueAtTime(0, time);
      envelope.gain.linearRampToValueAtTime(gain, time + .004);
      envelope.gain.setTargetAtTime(0, time + .004, decay);
      tone.connect(envelope).connect(effects);
      tone.start(time); tone.stop(time + 8 * decay);
      tone.onended = () => { tone.disconnect(); envelope.disconnect(); };
    }
  }

  function bed() {
    const now = ctx.currentTime, fade = ctx.createGain();
    fade.gain.value = 0;
    fade.gain.linearRampToValueAtTime(1, now + score.fadeSeconds);
    fade.connect(effects);
    const sources: AudioScheduledSourceNode[] = [];
    // All voices read a single mono buffer with staggered phases.
    const rng = createRng('linden-row'), noise = ctx.createBuffer(1, ctx.sampleRate * score.noiseSeconds, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = rng.range(-1, 1);
    function wash(hz: number, gain: number, output: AudioNode, type: BiquadFilterType) {
      const noiseSource = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), level = ctx.createGain();
      noiseSource.buffer = noise; noiseSource.loop = true;
      filter.type = type; filter.frequency.value = hz; filter.Q.value = .82;
      level.gain.value = gain;
      noiseSource.connect(filter).connect(level).connect(output);
      noiseSource.start(now, rng.range(0, noise.duration));
      sources.push(noiseSource);
    }
    function emitter() {
      const pan = ctx.createStereoPanner(), gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(pan).connect(fade);
      return {
        gain,
        place(x: number, z: number, radius: number, level: number, camera: PerspectiveCamera) {
          point.set(x, 1, z).applyMatrix4(camera.matrixWorldInverse);
          const d = Math.max(1, point.length());
          pan.pan.setTargetAtTime(.9 * point.x / d, ctx.currentTime, .05);
          gain.gain.setTargetAtTime(level / (1 + (d / radius) ** 2), ctx.currentTime, .05);
        },
      };
    }
    wash(score.city.hz, score.city.gain, fade, 'lowpass');
    const trees = street.planters.map(() => {
      const tree = emitter();
      wash(score.leaves.hz, score.leaves.gain, tree.gain, 'bandpass');
      return tree;
    });
    const traffic = street.cars.map((_, i) => {
      const car = emitter(), motor = ctx.createOscillator(), level = ctx.createGain();
      motor.type = 'triangle'; motor.frequency.value = score.motors[i]!;
      level.gain.value = .038;
      motor.connect(level).connect(car.gain);
      motor.start(now); sources.push(motor);
      wash(score.tires.hz, score.tires.gain, car.gain, 'bandpass');
      return { car, motor };
    });
    let next = 0;
    return {
      position(camera: PerspectiveCamera, cars: readonly Car[]) {
        const time = ctx.currentTime;
        if (time < next) return;
        next = time + 1 / 30;
        for (let i = 0; i < trees.length; i++) {
          const p = street.planters[i]!, sway = Math.sin((time - now) * street.swayHz * 2 * Math.PI + i);
          trees[i]!.place(p[0]!, p[1]!, score.leaves.radius, .58 + .4 * sway, camera);
        }
        for (let i = 0; i < traffic.length; i++) {
          const { car, motor } = traffic[i]!, p = cars[i]?.node.position;
          if (!p) { car.gain.gain.setTargetAtTime(0, time, .05); continue; }
          const dx = camera.position.x - p.x;
          const radial = street.cars[i]!.speed * dx / Math.max(1, Math.hypot(dx, camera.position.z - p.z));
          motor.frequency.setTargetAtTime(score.motors[i]! * 343 / (343 - radial), time, .08);
          car.place(p.x, p.z, score.tires.radius, 1, camera);
        }
      },
      stop(seconds: number) {
        const time = ctx.currentTime;
        fade.gain.cancelScheduledValues(time);
        fade.gain.setTargetAtTime(0, time, Math.max(.005, seconds / 6));
        sources[0]!.onended = () => fade.disconnect();
        for (const source of sources) source.stop(time + seconds);
      },
    };
  }

  let active: ReturnType<typeof bed> | undefined;
  return {
    enter(value = volume) {
      if (active || disposed) return;
      setLevel(value); active = bed(); ring();
    },
    leave(value = volume) {
      if (!active) return;
      setLevel(value); active.stop(score.fadeSeconds); active = undefined; ring();
    },
    update(camera: PerspectiveCamera, cars: readonly Car[], value: number) {
      if (value !== volume) setLevel(value);
      if (!muted) active?.position(camera, cars);
    },
    mute(value: boolean) { muted = value; setLevel(volume); },
    dispose() { disposed = true; active?.stop(0); active = undefined; effects.disconnect(); },
  };
}
