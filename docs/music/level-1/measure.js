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
//        await m.finds();        // each hidden find's sound, each way, by itself and in the band, beside the amber and the violin
//        await m.slides();       // each way the slide's dip can go: where its pitch goes, and how loud
//        await m.ceiling();      // every slider at 160%: the loudest sample
//
// The page's own names (makeEngine, S, SONG, LAND, paint) are its script's, and are read from here
// as they stand. A setting is put back after every drawing: the page saves its settings as it
// paints, and a test that leaves one changed finds it still changed after a reload.
// Mind that the page's last stage doubles its level and flattens its peaks (docs/NOTES.md), so
// `alone` turns the part down to a fifth first, where nothing is flattened, and compares there.
/* global makeEngine, S, LAND, SONG, extraData, paint */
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
    for (let i = 0; i < 200 && !(engine.ready && engine.extraReady); i++) { engine.decode(); await new Promise((done) => setTimeout(done, 25)); }
    if (!engine.ready) throw new Error('the recorded layers did not load');
    if (!engine.extraReady) throw new Error('the extra sounds did not load');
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

// ---------------------------------------------------------------- the hidden finds and the slide's dip (2026-12-25)

const rms = (d, t, span) => db(d, Math.max(0, t), span);
/** The loudest stretch of `win` seconds between t and t + span, in dB. */
function loudest(d, t, span, win = 0.15) {
  let best = -200;
  for (let at = t; at + win <= t + span; at += 0.01) best = Math.max(best, db(d, at, win));
  return +best.toFixed(1);
}
const minus = (a, b) => { const out = new Float32Array(a.length); for (let i = 0; i < a.length; i++) out[i] = a[i] - b[i]; return out; };
const one = (x) => +x.toFixed(1);
/** The strongest partial of d between lo and hi Hz, in the `len` seconds from t. */
function partial(d, t, len, lo, hi) {
  const a = Math.round(t * SR), n = Math.round(len * SR);
  let best = 0, power = 0;
  for (let f = lo; f <= hi; f *= 1.0015) {
    const w = (2 * Math.PI * f) / SR; let re = 0, im = 0;
    for (let i = 0; i < n; i++) { const v = d[a + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)); re += v * Math.cos(w * i); im += v * Math.sin(w * i); }
    if (re * re + im * im > power) { power = re * re + im * im; best = f; }
  }
  return best;
}
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const semis = (f, m) => +(12 * Math.log2(f / hz(m))).toFixed(2);
/** When a sound's loudness first comes within 20 dB of its loudest, and when it last is, in seconds from t0. */
function span(d, t0) {
  const w = Math.round(0.005 * SR), e = []; let top = -200;
  for (let i = 0; (i + 1) * w <= d.length; i++) { let sum = 0; for (let k = 0; k < w; k++) sum += d[i * w + k] ** 2; e.push(10 * Math.log10(sum / w + 1e-14)); if (i * 0.005 >= t0 - 0.2) top = Math.max(top, e[i]); }
  // (looked for from a fifth of a second before t0: a part drawn alone still lets a breath of the band through in a drawing's first moments, while the others fade out)
  const first = Math.max(0, Math.round((t0 - 0.2) / 0.005));
  const on = e.findIndex((v, i) => i >= first && v > top - 20), off = e.length - 1 - [...e].reverse().findIndex((v) => v > top - 20);
  return [+(on * 0.005 - t0).toFixed(3), +(off * 0.005 - t0).toFixed(3)];
}

// The three finds: the sixteenth each is taken on, and the bars to draw round it (find 2 is on the left of the island).
const FINDS = [{ n: 108, from: 5, to: 10 }, { n: 418, from: 25, to: 30, side: 'L' }, { n: 572, from: 34, to: 39 }];
const at = (n, from) => 0.1 + (n - from * 16) * 0.125;

/**
 * Each find's sound, each way. By itself (its own part alone at a fifth, where the page flattens nothing): the loudest
 * 150 ms and the first half second, above 400 Hz. The violin a find lets through is on the Strings, so it is found by
 * drawing the strings twice, with and without, and taking one from the other. Then what each adds to the whole band.
 * Beside them, sounds Drew has accepted: a piece of amber, and the violin in the home stretch.
 */
export async function finds() {
  const out = { alone: {}, inTheMix: {}, beside: {} };
  for (let k = 0; k < FINDS.length; k++) {
    const F = FINDS[k], t = at(F.n, F.from), side = F.side ? { side: F.side } : {}, name = `find ${k + 1}`;
    const part = async (find, solo) => above((await bars(F.from, F.to, { ...side, find, solo, vol: { [solo]: 0.2 } })).getChannelData(0));
    const row = {};
    for (const find of ['now', 'harp', 'violin']) {
      const d = await part(find, 'finds');
      row[find] = { loudest150: loudest(d, t, 3), firstHalfSecond: one(rms(d, t, 0.5)), twoSeconds: one(rms(d, t, 2)), from: span(d, t)[0] };
    }
    const sung = minus(await part('violin', 'strings'), await part('none', 'strings'));
    const [on, off] = span(sung, t);
    row.violinItself = { loudest150: loudest(sung, t, 4.5), firstHalfSecond: one(rms(sung, t, 0.5)), twoSeconds: one(rms(sung, t, 2)), from: on, to: off, bars: +(off / 2).toFixed(2) };
    out.alone[name] = row;
    const base = (await bars(F.from, F.to, { ...side, find: 'none' })).getChannelData(0), mix = {};
    for (const find of ['now', 'harp', 'violin']) {
      const d = (await bars(F.from, F.to, { ...side, find })).getChannelData(0);
      const hi = above(d), hiBase = above(base);
      mix[find] = { firstHalfSecond: one(rms(d, t, 0.5) - rms(base, t, 0.5)), twoSeconds: one(rms(d, t, 2) - rms(base, t, 2)), above400: { firstHalfSecond: one(rms(hi, t, 0.5) - rms(hiBase, t, 0.5)), twoSeconds: one(rms(hi, t, 2) - rms(hiBase, t, 2)), fourSeconds: one(rms(hi, t, 4) - rms(hiBase, t, 4)) } };
    }
    out.inTheMix[name] = mix;
  }
  // a piece of amber: bars 5 and 6 of Fern hollow, each note's first 150 ms
  {
    const d = above((await bars(4, 6, { solo: 'amber', vol: { amber: 0.2 } })).getChannelData(0));
    const notes = SONG.pieces.filter((p) => p.n >= 64 && p.n < 96 && p.snd.type === 'note');
    out.beside.amberNote150 = mean(notes.map((p) => db(d, at(p.n, 4), 0.15)));
  }
  // the violin where it has always been: the home stretch's first four bars, against the same bars without it
  {
    const set = (violin) => bars(32, 36, { violin, solo: 'strings', vol: { strings: 0.2 } });
    const d = above(minus((await set('home')).getChannelData(0), (await set('out')).getChannelData(0)));
    out.beside.violinAtHome = { loudest150: loudest(d, 0.1, 8), fourBars: one(rms(d, 0.1, 8)) };
  }
  // the third find's octave against the violin it doubles: bars 37 and 38
  {
    const F = FINDS[2], t = at(F.n, F.from), t37 = at(36 * 16, F.from);
    const high = above((await bars(F.from, F.to, { find: 'violin', solo: 'finds', vol: { finds: 0.2 } })).getChannelData(0));
    const set = (violin) => bars(F.from, F.to, { violin, find: 'none', solo: 'strings', vol: { strings: 0.2 } });
    const tune = above(minus((await set('home')).getChannelData(0), (await set('out')).getChannelData(0)));
    // (how far apart in time the two are: their loudness curves laid over each other, a millisecond at a time)
    const curve = (x) => { const w = Math.round(SR / 1000), e = []; for (let i = Math.round(t37 * SR / w); (i + 1) * w < (t37 + 4) * SR; i++) { let sum = 0; for (let j = 0; j < w; j++) sum += x[i * w + j] ** 2; e.push(Math.sqrt(sum / w)); } return e; };
    const a = curve(tune), b = curve(high); let lag = 0, best = -1;
    for (let shift = -60; shift <= 60; shift++) { let dot = 0, na = 0, nb = 0; for (let i = 60; i < a.length - 60; i++) { dot += a[i] * b[i + shift]; na += a[i] ** 2; nb += b[i + shift] ** 2; } const v = dot / Math.sqrt(na * nb); if (v > best) { best = v; lag = shift; } }
    out.beside.octave = { octave: one(rms(high, t37, 4)), violinUnderIt: one(rms(tune, t37, 4)), octaveLateByMs: lag, alike: +best.toFixed(2), from: span(high, t)[0], to: span(high, t)[1] };
  }
  return out;
}

/** A find's flourish, read back: when its first note and its landing sound, and the pitch of the landing's top note. */
export async function flourish() {
  /* global FLOURISH */
  const out = {};
  for (let k = 0; k < FINDS.length; k++) {
    const F = FINDS[k], t = at(F.n, F.from), d = (await bars(F.from, F.to, { ...(F.side ? { side: F.side } : {}), find: 'harp', solo: 'finds', vol: { finds: 0.2 } })).getChannelData(0);
    const notes = FLOURISH[k], landAt = Math.max(...notes.filter(([, , loud]) => loud === 1).map(([s]) => s)), top = Math.max(...notes.filter(([s]) => s === landAt).map(([, m]) => m));
    const first = notes[0];
    out[`find ${k + 1}`] = {
      notes: notes.length, firstNoteAt: span(d, t)[0],
      firstNoteOff: semis(partial(d, t + 0.005, 0.06, hz(first[1]) * 0.94, hz(first[1]) * 1.06), first[1]),
      landingAt: +(landAt * 0.125).toFixed(3), landingTopNote: top,
      landingTopOff: semis(partial(d, t + landAt * 0.125 + 0.01, 0.2, hz(top) * 0.94, hz(top) * 1.06), top),
      peak: +d.reduce((top, v) => Math.max(top, Math.abs(v)), 0).toFixed(3),
    };
  }
  return out;
}

/**
 * The slide in bar 28 (left of the island, on the G sharp chord), each way its dip can go: how far its pitch is from the
 * bar's bass note as it sounds (read off the partial near 415 Hz, which both the synth's cello and the recorded one have), and how loud it is by itself above 400 Hz over the
 * 400 ms a slide lasts. Then the same loudness for the three slides left of the island, and what each adds in the band.
 */
export async function slides(values = ['now', 'key', 'small', 'real']) {
  const out = { bar28: {}, leftOfTheIsland: {}, inTheMix: {} }, root = 44;   // G sharp 2; the synth's cello plays it an octave up
  for (const dipTo of values) {
    const d = (await bars(27, 28, { side: 'L', dipTo, solo: 'slides', vol: { slides: 0.2 } })).getChannelData(0);
    const off = (t) => { const f = partial(d, 0.1 + t - 0.04, 0.08, hz(root + 24) * 0.8, hz(root + 24) * 1.07); return semis(f, root + 24); };
    out.bar28[dipTo] = { semitonesOffAt: { '0.04 s': off(0.04), '0.16 s': off(0.16), '0.27 s': off(0.27), '0.38 s': off(0.38), '0.55 s': off(0.55) }, above400: one(rms(above(d), 0.1, 0.4)), all: one(rms(d, 0.1, 0.4)) };
  }
  const beats = [400, 424, 432].map((n) => at(n, 24));
  const base = (await bars(24, 28, { side: 'L', slide: 'none' })).getChannelData(0);
  for (const dipTo of values) {
    const d = above((await bars(24, 28, { side: 'L', dipTo, solo: 'slides', vol: { slides: 0.2 } })).getChannelData(0));
    out.leftOfTheIsland[dipTo] = beats.map((t) => one(rms(d, t, 0.4)));
    const m = (await bars(24, 28, { side: 'L', dipTo })).getChannelData(0), hi = above(m), hiBase = above(base);
    out.inTheMix[dipTo] = { all: beats.map((t) => one(rms(m, t, 0.4) - rms(base, t, 0.4))), above400: beats.map((t) => one(rms(hi, t, 0.4) - rms(hiBase, t, 0.4))) };
  }
  return out;
}

/** Every slider at 160%, each find's way and the real cello: the loudest sample anywhere. The page's ceiling is 0.99. */
export async function ceiling() {
  const vol = { amber: 1.6, strings: 1.6, drums: 1.6, pulse: 1.6, hits: 1.6, slides: 1.6, finds: 1.6 }, out = {};
  for (const find of ['now', 'harp', 'violin']) {
    let top = 0;
    for (const F of FINDS) { const d = (await bars(F.from, F.to, { ...(F.side ? { side: F.side } : {}), find, dipTo: 'real', vol })).getChannelData(0); for (let i = 0; i < d.length; i++) top = Math.max(top, Math.abs(d[i])); }
    out[find] = +top.toFixed(3);
  }
  return out;
}
