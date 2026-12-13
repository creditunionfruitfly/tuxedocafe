/** Shared output for music and effects, opened only when playback needs it. */
export class AudioMixer {
  #context: AudioContext | undefined;
  #output: GainNode | undefined;
  #music: GainNode | undefined;
  #ducked = false;
  #volume: number;

  constructor(volume: number) { this.#volume = volume; }

  get context(): AudioContext { return this.#context ??= new AudioContext(); }

  get output(): GainNode {
    if (this.#output) return this.#output;
    const context = this.context;
    const output = context.createGain();
    output.gain.value = this.#volume ** 2;
    output.connect(context.destination);
    return this.#output = output;
  }

  /** A separate submix keeps purr ducking independent of track and user volume. */
  get music(): GainNode {
    if (!this.#music) {
      this.#music = this.context.createGain();
      this.#music.gain.value = this.#ducked ? .71 : 1;
      this.#music.connect(this.output);
    }
    return this.#music;
  }

  duckMusic(active: boolean): void {
    if (active === this.#ducked) return;
    this.#ducked = active;
    this.#music?.gain.setTargetAtTime(active ? .71 : 1, this.context.currentTime, active ? .09 : .3);
  }

  setVolume(volume: number): void {
    this.#volume = volume;
    this.#output?.gain.setTargetAtTime(volume ** 2, this.context.currentTime, .08);
  }
}
