// A measuring tool for the level 1 song page, for the dev server. Nobody who works on this can
// hear it, and nothing may play aloud on Drew's Mac, so a sound is judged by drawing bars of the
// page's own engine to memory and measuring them.
//
//   1. sh docs/music/level-1/make-page.sh
//   2. Open  http://localhost:5173/docs/music/level-1/out/index.html?mute   (the dev server serves it;
//      ?mute keeps the live page silent, and a drawing to memory is never heard)
//   3. In the console:
//        const m = await import('/docs/music/level-1/measure.js');
//        await m.alone(['both', 'timp', 'cello'], 'land');   // each landing sound by itself
//        await m.inTheMix(['both', 'timp'], 'land');           // what each adds to the whole band
//
// The page's own names (makeEngine, S, SONG, LAND, paint) are its script's, and are read from here
// as they stand. A setting is put back after every drawing: the page saves its settings as it
// paints, and a test that leaves one changed finds it still changed after a reload.
// Mind that the page's last stage doubles its level and flattens its peaks (docs/NOTES.md), so
// `alone` turns the part down to a fifth first, where nothing is flattened, and compares there.
/* global makeEngine, S, LAND, paint */
const SR = 44100;

/** Bars `from` up to `to` (counted from 0) through the page's engine, with `set` laid over its settings. */
export async function bars(from, to, set = {}, levels = null) {
  const seconds = (to - from) * 2 + 1.5;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * SR), SR);
  const keep = JSON.parse(JSON.stringify(S));
  const keepLevels = { ...LAND };
  Object.assign(S, set, set.vol ? { vol: { ...S.vol, ...set.vol } } : {});
  if (levels) Object.assign(LAND, levels);
  try {
    const engine = makeEngine(ctx);
    engine.apply();
    engine.decode();
    for (let i = 0; i < 200 && !engine.ready; i++) await new Promise((done) => setTimeout(done, 25));
    if (!engine.ready) throw new Error('the recorded layers did not load');
    for (let n = from * 16; n < to * 16; n++) engine.step(n, 0.1 + (n - from * 16) * 0.125);
    return await ctx.startRendering();
  } finally {
    Object.assign(S, keep);
    Object.assign(LAND, keepLevels);
    paint();
  }
}

/** A second-order high-pass, for what a phone's speaker plays (it fades below about 400 Hz). */
export function above(x, hz = 400) {
  const w = (2 * Math.PI * hz) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * Math.SQRT1_2);
  const b0 = (1 + c) / 2, b1 = -(1 + c), a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
const db = (d, t, span) => { let s = 0; const a = Math.floor(t * SR), b = Math.floor((t + span) * SR); for (let i = a; i < b; i++) s += d[i] * d[i]; return 10 * Math.log10(s / (b - a) + 1e-12); };
const mean = (list) => +(list.reduce((x, y) => x + y, 0) / list.length).toFixed(1);

// Windfall, bars 13 to 17: five landings, on these sixteenths.
const WINDFALL = { from: 12, to: 17, at: [208, 224, 240, 248, 256] };
const when = (set) => set.at.map((n) => 0.1 + (n - set.from * 16) * 0.125);

/** Each value of the setting `key` by itself (the Landings part alone, turned down to a fifth): how loud in the 150 ms after a landing, all of it and above 400 Hz. */
export async function alone(values, key, levels = null, set = WINDFALL) {
  const out = {};
  for (const value of values) {
    const d = (await bars(set.from, set.to, { [key]: value, solo: 'hits', vol: { hits: 0.2 } }, levels)).getChannelData(0);
    const high = above(d);
    let peak = 0;
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    out[value] = { all150: mean(when(set).map((t) => db(d, t, 0.15))), above400: mean(when(set).map((t) => db(high, t, 0.15))), above400over400ms: mean(when(set).map((t) => db(high, t, 0.4))), peak: +peak.toFixed(3) };
  }
  return out;
}

/** What each value of the setting `key` adds to the whole band in the 150 ms after a landing, against `none`. (The page's flattened peaks make these small: compare them with each other, not with the game's.) */
export async function inTheMix(values, key, levels = null, set = WINDFALL) {
  const base = (await bars(set.from, set.to, { [key]: 'none' })).getChannelData(0);
  const out = {};
  for (const value of values) {
    const d = (await bars(set.from, set.to, { [key]: value }, levels)).getChannelData(0);
    out[value] = when(set).map((t) => +(db(d, t, 0.15) - db(base, t, 0.15)).toFixed(1));
  }
  return out;
}
