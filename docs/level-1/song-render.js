// A measuring tool for the rebuilt level 1's sound, for the dev server. Nobody who works on this
// can hear it and nothing may play aloud on Drew's Mac, so this draws the game's own sound to
// memory instead: the robot (song-bot.js) plays the level in the game, a frame at a time, while
// the game's own Sound draws into a buffer that is never sent to a speaker. Then it measures.
//
//   1. Sound off, as ever:  localStorage['rr-sound1'] = '0'
//   2. Open  http://localhost:5173/?nopause&ending   (and do not click in the page)
//   3. In the console:
//        const { render } = await import('/docs/level-1/song-render.js');
//        const r = await render({ side: 'L' });
//
// It answers with: how steady the tempo was; how far each piece's note, each landing's hit and
// each slide's note fell from its place in the music; which parts of the band played each bar;
// how loud each section came out, and whether anything went over full scale. With `mute`, a list
// of sounds to leave out ('pulse', 'landing', 'slide', 'amber'), the same run can be drawn twice
// to see what one of them adds.
import { robot } from './song-bot.js';

const RATE = 44100;

export async function render({ side = 'L', miss = 0, off = 0, seconds = 85, mute = [], synth = false, keep = false } = {}) {
  const g = window.rrGame;
  const sound = g.sound;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  // (the game's Sound only plays into a context that says it is running: this one is, in its own time)
  const live = new Proxy(ctx, {
    get(target, key) {
      if (key === 'state') return 'running';
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const was = { muted: sound.muted, ctx: sound.ctx, wantRecorded: sound.wantRecorded, score: sound.score };
  sound.muted = false;
  sound.build(live);
  sound.ctx = live;
  sound.wantRecorded = !synth;
  if (!synth) await sound.loadRecorded(live);
  else sound.layers = null;
  Object.assign(sound, { t0: 0.1, next: 0, groundNext: -1, amberStep: -1e9, mode: 'quiet', lag: 0, ahead: 0 });
  if (mute.includes('pulse')) sound.score = { ...was.score, pulse: 0 };

  // listen in on what the game asks for
  const log = { steps: new Map(), pieces: [], lands: [], slides: [], bars: [], restarts: 0, bumps: 0 };
  let tag = null;
  const tap = (name, before, skip = false) => {
    const real = sound[name].bind(sound);
    sound[name] = (...args) => {
      const leave = before(...args);
      if (skip) return undefined;
      const out = real(...args);
      if (typeof leave === 'function') leave();
      return out;
    };
  };
  tap('step', (c, n, t) => {
    if (!log.steps.has(n)) log.steps.set(n, t);
    return () => { if ((n & 15) === 0) log.bars[n >> 4] = { taped: sound.taped, parts: sound.taped ? [...sound.tape.voices.keys()] : Object.keys(sound.playing ?? {}).filter((k) => sound.playing[k]) }; };
  });
  tap('tapeStop', () => { if (sound.tape.rolling && sound.mode === 'chase') log.restarts++; });
  tap('piece', (at, midi) => { tag = { at, midi, list: log.pieces }; return () => { tag = null; }; }, mute.includes('amber'));
  tap('landing', (at) => { tag = { at, list: log.lands }; return () => { tag = null; }; }, mute.includes('landing'));
  tap('chime', (c, t) => { if (tag && tag.list === log.pieces && tag.t === undefined) { tag.t = t; tag.list.push(tag); } });
  tap('bow', (c, o) => { if (tag && tag.list === log.lands && tag.t === undefined) { tag.t = o.t; tag.list.push(tag); } });
  tap('bowedDip', (c, t, at) => { tag = { at, asked: t, midi: null, list: log.slides }; return () => { tag = null; }; }, mute.includes('slide'));
  tap('hiss', (c, o) => { if (tag && tag.list === log.slides && tag.t === undefined) { tag.t = o.t; tag.s = g.st.s; tag.list.push(tag); } });
  tap('bump', () => { log.bumps++; });

  const bot = await robot({ side, miss, off });
  const frames = Math.floor((seconds - 0.5) * 60);
  for (let k = 1; k <= frames; k++) {
    ctx.suspend(k / 60).then(() => {
      if (!bot.done()) bot.frame();
      else window.rr.view.update((window.rrBotClock += 1 / 60), window.rr.renderer); // (the catch rings out while the scene plays on)
      sound.schedule();
      ctx.resume();
    });
  }
  const buffer = await ctx.startRendering();
  for (const name of ['step', 'tapeStop', 'piece', 'landing', 'chime', 'bow', 'bowedDip', 'hiss', 'bump']) delete sound[name];
  Object.assign(sound, was);
  sound.mode = 'quiet';

  // ---- the measuring
  const run = bot.summary();
  const layout = bot.layout;
  const L = buffer.getChannelData(0);
  const R = buffer.getChannelData(1);
  const db = (x) => (x > 0 ? +(20 * Math.log10(x)).toFixed(1) : -120);
  const level = (from, to) => {
    let sum = 0, peak = 0, over = 0, bad = 0;
    const a = Math.max(0, Math.floor(from * RATE)), b = Math.min(L.length, Math.floor(to * RATE));
    for (let i = a; i < b; i++) {
      const l = L[i], r = R[i];
      if (Number.isNaN(l) || Number.isNaN(r)) bad++;
      sum += l * l + r * r;
      const m = Math.max(Math.abs(l), Math.abs(r));
      if (m > peak) peak = m;
      if (m > 1) over++;
    }
    return { rms: db(Math.sqrt(sum / Math.max(1, 2 * (b - a)))), peak: db(peak), over, bad };
  };
  const steps = [...log.steps.entries()].sort((x, y) => x[0] - y[0]);
  const when = (n) => log.steps.get(n);
  // the tempo: a sixteenth is 0.125 s
  const gaps = [];
  for (let i = 1; i < steps.length; i++) if (steps[i][0] === steps[i - 1][0] + 1 && steps[i][0] > 40) gaps.push(steps[i][1] - steps[i - 1][1]);
  const mean = gaps.reduce((x, y) => x + y, 0) / gaps.length;
  // where the music is for a place on the trail (trail meters, the lead-in's 3 m included)
  const bars = layout.bars;
  const nAt = (s) => { const m = s - 3; let i = bars.length - 1; while (i > 0 && bars[i].m > m) i--; return i * 16 + ((m - bars[i].m) * 4) / bars[i].stride; };
  const offs = (list) => list.map((p) => ({ ...p, n: Math.round(nAt(p.at)) })).filter((p) => when(p.n) !== undefined).map((p) => (p.t - when(p.n)) * 1000);
  const spread = (list) => (list.length ? { count: list.length, earliest: +Math.min(...list).toFixed(1), latest: +Math.max(...list).toFixed(1) } : { count: 0 });
  // each bar's band, against what is written
  const wrong = [];
  layout.bars.forEach((b, i) => {
    const got = log.bars[i];
    if (!got) return;
    const want = synth ? b.parts.filter((p) => p !== 'base' && p !== 'kick') : b.parts;
    const have = got.parts.filter((p) => want.includes(p) || !['busy'].includes(p) || want.includes('busy'));
    const a = [...want].sort().join(','), h = [...have].sort().join(',');
    if (a !== h) wrong.push(`bar ${i + 1}: wanted ${a}, had ${h}`);
  });
  const bar0 = when(0) ?? 0;
  const sections = layout.sections.map((s) => {
    const from = when(s.bar * 16), to = when((s.bar + s.bars) * 16) ?? when((s.bar + s.bars) * 16 - 1);
    return from === undefined || to === undefined ? { name: s.name } : { name: s.name, ...level(from, to) };
  });
  const out = {
    run: { side, amber: run.amber, bumps: run.bumps.length, caught: Boolean(run.caught) },
    tempo: { sixteenths: gaps.length, mean: +(mean * 1000).toFixed(2), shortest: +(Math.min(...gaps) * 1000).toFixed(1), longest: +(Math.max(...gaps) * 1000).toFixed(1), tapeRestarts: log.restarts },
    notesOffTheirSixteenthMs: spread(offs(log.pieces)),
    landingsOffTheirBeatMs: spread(offs(log.lands)),
    slidesOffTheirBeatMs: spread(offs(log.slides.filter((p) => p.at !== undefined))),
    slidesForNoTrunk: log.slides.filter((p) => p.at === undefined).length,
    landings: log.lands.length,
    slides: log.slides.length,
    bandWrongIn: wrong,
    firstBarWithTheViolin: log.bars.findIndex((b) => b && b.parts.includes('tune')) + 1,
    recordedBars: log.bars.filter((b) => b && b.taped).length,
    whole: level(bar0, Math.min(seconds, bar0 + 84)),
    sections,
    ending: when(639) === undefined ? null : level(when(639) + 0.125, when(639) + 3.2),
  };
  if (keep) window.rrRender = { buffer, log, out };
  return out;
}

/** How much louder a stretch of one render is than the same stretch of another: for seeing what a sound adds. */
export function lift(a, b, times, span) {
  const one = (buffer, t) => {
    const d = buffer.getChannelData(0), e = buffer.getChannelData(1);
    let sum = 0;
    const from = Math.floor(t * RATE), to = Math.min(d.length, Math.floor((t + span) * RATE));
    for (let i = from; i < to; i++) sum += d[i] * d[i] + e[i] * e[i];
    return sum / Math.max(1, to - from);
  };
  const out = times.map((t) => 10 * Math.log10(one(a, t) / one(b, t)));
  return { count: out.length, least: +Math.min(...out).toFixed(1), most: +Math.max(...out).toFixed(1), mean: +(out.reduce((x, y) => x + y, 0) / out.length).toFixed(1) };
}
