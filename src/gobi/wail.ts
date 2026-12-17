// The guitar's wail on a hidden find: the song page's "Squeal", which Drew picked, through the page's
// own fuzz amp. The recorded guitar only has a plain held note at two of the finds and nothing at the
// first, so this is made here, once, when the song loads.

const SECONDS = 1.5; // a second of wail, then its echoes
/** How loud it ends up, against the recorded lead's -24 dB: meant to be noticed. */
const LEVEL = 10 ** (-18.5 / 20);

export async function renderWail(rate: number, midi: number): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.ceil(SECONDS * rate), rate);
  const gain = (v: number, to?: AudioNode) => {
    const g = ctx.createGain();
    g.gain.value = v;
    if (to) g.connect(to);
    return g;
  };
  const filter = (type: BiquadFilterType, hz: number, q: number, db = 0) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.gain.value = db;
    return f;
  };
  // the amp: fuzz at 85%, with the page's brightness
  const post = gain(1, ctx.destination);
  const echo = ctx.createDelay(1);
  echo.delayTime.value = 0.33;
  const again = gain(0.26, echo);
  post.connect(echo);
  echo.connect(again);
  echo.connect(gain(0.24, ctx.destination));
  const fuzz = ctx.createWaveShaper();
  const curve = new Float32Array(2048);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.max(-0.55, Math.min(0.9, 9 * (i / 1023.5 - 1) + 0.12)) - 0.1;
  fuzz.curve = curve;
  fuzz.oversample = '4x';
  const pre = gain(8.85);
  pre.connect(filter('highpass', 140, 0.7)).connect(fuzz).connect(filter('peaking', 2000, 0.9, 1)).connect(filter('lowpass', 4180, 0.7)).connect(filter('lowpass', 4807, 0.7)).connect(filter('highpass', 110, 0.7)).connect(post);

  // the note: bent up into pitch, held with a widening shake, and pushed a little sharp as it goes
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const long = 1;
  const string = ctx.createOscillator();
  string.type = 'sawtooth';
  string.frequency.setValueAtTime(hz * 0.94, 0);
  string.frequency.exponentialRampToValueAtTime(hz, 0.1);
  string.frequency.exponentialRampToValueAtTime(hz * 1.05, long);
  const shake = ctx.createOscillator();
  shake.frequency.value = 6.5;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, 0.15);
  depth.gain.linearRampToValueAtTime(hz * 0.018, 0.6);
  shake.connect(depth).connect(string.frequency);
  const swell = gain(0, pre);
  swell.gain.setValueAtTime(0, 0);
  swell.gain.linearRampToValueAtTime(0.5, 0.01);
  swell.gain.setValueAtTime(0.5, long - 0.25);
  swell.gain.linearRampToValueAtTime(0, long);
  string.connect(swell);
  for (const o of [string, shake]) {
    o.start(0);
    o.stop(long + 0.02);
  }
  const made = await ctx.startRendering();
  // set to a known loudness
  const data = made.getChannelData(0);
  const n = Math.floor(0.7 * rate);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += data[i] * data[i];
  const k = LEVEL / Math.max(1e-6, Math.sqrt(sum / n));
  for (let i = 0; i < data.length; i++) data[i] *= k;
  return made;
}
