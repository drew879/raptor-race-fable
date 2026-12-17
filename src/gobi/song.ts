// Level 2's song: Drew's picks from the Ableton page, cut into three files that run together
// (music/ableton/level-2/cut_game.py makes them in public/music/gobi).
//
//   band    everything that plays whatever happens
//   lead    the guitar with the tune. It runs silently the whole time and is let through a note at
//           a time: a piece of amber collected opens it, a piece missed shuts it.
//   synth   the canyon's synth, which takes the tune for one phrase. Let through the same way.
//
// The song is the level's clock. `at` is where it is, in seconds from the top; the game reads it
// every frame and puts the runner there. While the sound is running `at` follows the sound; if
// there is none (not loaded, not allowed, the phone took it away) it runs on the game's own time,
// and the sound joins in where the level is when it can.
//
// `at` is what is being HEARD. A phone plays a sound a little after it is asked to (some tens of
// milliseconds on its own speaker, a fifth of a second over Bluetooth), and reports how long:
// `lag` is that, and the picture is held back by it, so a note is heard as its amber is reached.
// Whoever opens the gates has to do it at least `lag` ahead of `at`.

interface Sheet {
  seconds: number;
  synthAt: number;
  synthSeconds: number;
}
type Tune = 'lead' | 'synth';

const FILES = ['band', 'lead', 'synth'] as const;
/** The three finds' wails, in the order they come: the guitar's squeal, on B and then on E. */
const WAILS = ['wail-b', 'wail-e', 'wail-e'] as const;

export class Song {
  /** Seconds from the top of the song. */
  at = 0;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private bus!: GainNode;
  private gates!: Record<Tune, GainNode>;
  private sheet: Sheet | null = null;
  private buffers: Record<(typeof FILES)[number], AudioBuffer> | null = null;
  /** Seconds to skip at the start of the files: see `load`. */
  private skip = 0;
  private loading: Promise<void> | null = null;
  private sources: AudioBufferSourceNode[] = [];
  /** The context's time at the top of the song, while the sound is running. */
  private top = 0;
  /** Seconds from asking for a sound to hearing it. */
  lag = 0;
  /** Added to the lag by hand, in seconds (the pause sheet's Sound timing). */
  nudge = 0;
  /** The hidden finds' wails. */
  private wails = new Map<string, AudioBuffer>();
  private wailing: AudioBufferSourceNode | null = null;
  private rolling = false;
  private playing = false;
  private wanted = false;
  private stale = false;
  private on: boolean;

  constructor(on: boolean) {
    this.on = on;
    // Sound may only start from a tap, and on an iPhone only from the end of one. After time away
    // the old context can't be trusted to start again, so the next tap makes a new one.
    const unlock = () => this.unlock();
    for (const type of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(type, unlock, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stale = true;
    });
  }

  /** The level has been picked: from the end of this tap on, sound is wanted. */
  arm() {
    this.wanted = true;
  }

  private unlock() {
    if (!this.wanted) return;
    if (!this.ctx || this.stale) this.build();
    // (even while paused: nothing is sounding then, and an iPhone only lets a tap do this)
    if (this.ctx!.state !== 'running') void this.ctx!.resume().catch(() => undefined);
  }

  private build() {
    this.stale = false;
    this.halt();
    void this.ctx?.close().catch(() => undefined);
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    // the page's own chain: every part into one bus, a compressor, then a soft ceiling
    this.bus = ctx.createGain();
    this.bus.gain.value = 1.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 6;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.14;
    const post = ctx.createGain();
    post.gain.value = 0.62;
    const ceiling = ctx.createWaveShaper();
    const curve = new Float32Array(4096);
    for (let i = 0; i < curve.length; i++) {
      const x = 2 * (i / 2047.5 - 1);
      const a = Math.abs(x);
      curve[i] = Math.sign(x) * (a <= 0.78 ? a : 0.78 + 0.15 * Math.tanh((a - 0.78) / 0.15));
    }
    ceiling.curve = curve;
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 1 : 0;
    this.bus.connect(comp).connect(post).connect(ceiling).connect(this.master).connect(ctx.destination);
    this.gates = { lead: ctx.createGain(), synth: ctx.createGain() };
    for (const gate of Object.values(this.gates)) {
      gate.gain.value = 0;
      gate.connect(this.bus);
    }
  }

  /** Fetch the song and make it ready to play. Resolves either way: without it the level runs silent. */
  load(): Promise<void> {
    this.loading ??= (async () => {
      try {
        const base = `${import.meta.env.BASE_URL}music/gobi/`;
        const get = async (name: string) => {
          const reply = await fetch(base + name);
          if (!reply.ok) throw new Error(`${name}: ${reply.status}`);
          return reply;
        };
        const [sheet, ...files] = await Promise.all([get('song.json').then((r) => r.json() as Promise<Sheet>), ...FILES.map((f) => get(`${f}.m4a`).then((r) => r.arrayBuffer()))]);
        if (!this.ctx) this.build();
        const ctx = this.ctx!;
        // (the old callback form too: some iPhones only have that one)
        const unpack = (d: ArrayBuffer) => new Promise<AudioBuffer>((resolve, reject) => void ctx.decodeAudioData(d, resolve, reject)?.catch?.(reject));
        const [band, lead, synth] = await Promise.all((files as ArrayBuffer[]).map(unpack));
        // The encoder puts a twentieth of a second of nothing at the front, which a decoder is meant
        // to take off again. One that leaves it on gives a longer sound: skip it then.
        this.skip = band.duration - (sheet as Sheet).seconds > 0.03 ? 2112 / 44100 : 0;
        this.sheet = sheet as Sheet;
        this.buffers = { band, lead, synth };
        // (no wail is not worth losing the song over)
        for (const name of new Set(WAILS)) void get(`${name}.m4a`).then((r) => r.arrayBuffer()).then(unpack).then((b) => this.wails.set(name, b), () => undefined);
      } catch {
        this.loading = null; // try again next time the level is opened
      }
    })();
    return this.loading;
  }

  get ready() {
    return this.buffers !== null;
  }

  setOn(on: boolean) {
    this.on = on;
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.04);
  }

  play(from: number) {
    this.halt();
    this.at = from;
    this.playing = true;
    this.wanted = true;
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }

  pause() {
    this.playing = false;
    this.halt();
    void this.ctx?.suspend().catch(() => undefined);
  }

  resume() {
    this.play(this.at);
  }

  /** The level is put away: no sound from here until it is picked again. */
  stop() {
    this.pause();
    this.wanted = false;
  }

  private halt() {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* never started */
      }
      s.disconnect();
    }
    this.sources = [];
    this.rolling = false;
    this.wailing = null;
  }

  /** What the phone says its sound is late by. Anything absurd is not believed. */
  private reported(ctx: AudioContext): number {
    const told = (ctx.outputLatency || 0) > 0 ? ctx.outputLatency : (ctx.baseLatency || 0) + 0.01;
    return Math.min(0.35, told);
  }

  /** Start the files where the level is now. */
  private roll(ctx: AudioContext) {
    const b = this.buffers!;
    const sheet = this.sheet!;
    // `at` is what should be heard now, so what is asked for now is already `lag` further on
    this.lag = Math.max(0, this.reported(ctx) + this.nudge);
    const when = ctx.currentTime + 0.06;
    const from = this.at + this.lag + 0.06;
    this.top = when - from;
    const start = (buffer: AudioBuffer, to: AudioNode, opens: number) => {
      const into = from - opens;
      if (into >= buffer.duration) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(to);
      src.start(when + Math.max(0, -into), this.skip + Math.max(0, into));
      this.sources.push(src);
    };
    for (const gate of Object.values(this.gates)) {
      gate.gain.cancelScheduledValues(0);
      gate.gain.value = 0;
    }
    start(b.band, this.bus, 0);
    start(b.lead, this.gates.lead, 0);
    start(b.synth, this.gates.synth, sheet.synthAt);
    this.rolling = true;
  }

  /** Move the clock on by a frame. */
  tick(dt: number) {
    if (!this.playing) return;
    this.at += dt;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.buffers) {
      // no sound just now: the level goes on without it
      if (this.rolling) this.halt();
      return;
    }
    if (!this.rolling) this.roll(ctx);
    // Follow the sound. The context's clock moves in steps, so small differences are eased away
    // and only a real one (a long frame, a hiccup) is jumped.
    // The reported lag wanders, and changes when headphones are put on: it is followed slowly.
    this.lag += (Math.max(0, this.reported(ctx) + this.nudge) - this.lag) * Math.min(1, dt * 1.5);
    const heard = ctx.currentTime - this.top - this.lag;
    const off = heard - this.at;
    if (Math.abs(off) > 0.1) this.at = heard;
    else this.at += off * Math.min(1, dt * 6);
  }

  /** Let the tune through, or shut it, from a moment `t` in the song. */
  tune(which: Tune, open: boolean, t: number) {
    const ctx = this.ctx;
    if (!ctx || !this.rolling) return;
    const when = Math.max(ctx.currentTime, this.top + t - (open ? 0.008 : 0.014));
    this.gates[which].gain.setTargetAtTime(open ? 1 : 0, when, open ? 0.002 : 0.007);
  }

  /** Forget what has been asked of the tune but not played yet. It stays as it is, open or shut, until asked again. */
  forget() {
    const ctx = this.ctx;
    if (!ctx || !this.rolling) return;
    for (const gate of Object.values(this.gates)) gate.gain.cancelScheduledValues(ctx.currentTime);
  }

  /** Shut the tune now, and forget what was asked of it from here on (a bump). */
  hush() {
    const ctx = this.ctx;
    if (!ctx || !this.rolling) return;
    for (const gate of Object.values(this.gates)) {
      gate.gain.cancelScheduledValues(ctx.currentTime);
      gate.gain.setTargetAtTime(0, ctx.currentTime, 0.007);
    }
    this.unwail();
  }

  /** A hidden find's wail (0, 1 or 2) at a moment `t` in the song. */
  wail(which: number, t: number) {
    const ctx = this.ctx;
    const buffer = this.wails.get(WAILS[which]);
    if (!ctx || !this.rolling || !buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.bus);
    src.start(Math.max(ctx.currentTime, this.top + t - 0.004), this.skip);
    src.onended = () => src.disconnect();
    this.wailing = src;
    this.sources.push(src);
  }

  /** The find got away after all. */
  unwail() {
    try {
      this.wailing?.stop();
    } catch {
      /* never started */
    }
    this.wailing = null;
  }

  /** For the copied result and the pause sheet: the lag in use, in milliseconds. */
  get timing() {
    const ctx = this.ctx;
    const told = ctx ? Math.round((ctx.outputLatency || 0) * 1000) : 0;
    const base = ctx ? Math.round((ctx.baseLatency || 0) * 1000) : 0;
    return { lag: Math.round(this.lag * 1000), told, base, nudge: Math.round(this.nudge * 1000) };
  }

  /** For tests: what the sound is doing. */
  get state() {
    return { context: this.ctx?.state ?? 'none', rolling: this.rolling, at: this.at, lag: this.lag, wails: this.wails.size, heard: this.ctx && this.rolling ? this.ctx.currentTime - this.top - this.lag : null, skip: this.skip, ready: this.ready };
  }
}
