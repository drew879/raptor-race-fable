#!/usr/bin/env node
// Pull every note of the level 2 song out of the song page, so the Ableton set is made from the same
// source as the page and can be made again when the song changes.
//
//     node music/ableton/level-2/extract.mjs            (writes song.json beside this file)
//     node music/ableton/level-2/extract.mjs --print    (a summary only)
//
// Settings in picks.json (beside this file) are laid over the page's opening ones first.
//
// The song lives in the one <script> of docs/music/level-2/song.html. Everything from 'use strict' down
// to the comment that opens the transport needs no page, so it runs here as it stands: compile() works
// out the tune from the page's opening settings (DEFAULTS, which are Drew's picks), and the band is made
// a sixteenth at a time inside makeEngine() by E.step(). To see what the band plays, a recorder call is
// put at the top of each of the page's sound functions before the code is run, and the audio context it
// is handed does nothing. The page itself is never changed.
//
// Times in the file are in beats from the top of the song (a bar is four), whatever the tempo; lengths
// are in beats too. `tempo` says how fast each bar goes.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE = path.resolve(HERE, '../../../docs/music/level-2/song.html');
const OUT = path.join(HERE, 'song.json');

const html = fs.readFileSync(PAGE, 'utf8');
const from = html.indexOf("<script>\n'use strict';");
const to = html.indexOf('// ------------------------------------------------------------------ the transport');
if (from < 0 || to < 0) throw new Error('song.html has changed shape: the start of its script or "the transport" was not found');
let src = html.slice(from + '<script>'.length, to);

const SOUNDS = ['kick', 'snare', 'hat', 'tom', 'crash', 'voice', 'drone', 'pluck', 'synthLead', 'wind', 'riser', 'squeal'];
for (const name of SOUNDS) {
  const re = new RegExp(`function ${name}\\(([^)]*)\\) \\{`);
  const m = src.match(re);
  if (!m) throw new Error(`song.html has changed shape: no function ${name}()`);
  const params = m[1].split(',').map((p) => p.trim().split('=')[0].trim()).filter(Boolean);
  src = src.replace(re, (s) => `${s} REC('${name}', {${params.join(', ')}});`);
}
// picks.json, beside this file, holds settings that differ from the page's opening ones (the picks Drew has made
// on the page since it was last given new opening settings). They are laid over the page's own before the song is worked out.
const PICKS = path.join(HERE, 'picks.json');
const picks = fs.existsSync(PICKS) ? JSON.parse(fs.readFileSync(PICKS, 'utf8')).settings : {};
src += `
let game = null;
(function lay(to, from) { for (const k in from) { if (from[k] && typeof from[k] === 'object') lay(to[k], from[k]); else to[k] = from[k]; } })(S, PICKS);
compile();
const __E = makeEngine(CTX);
for (let n = 0; n <= SONG.total * 16; n++) { NOW.n = n; __E.step(n, tAt(n)); }
OUT.SONG = SONG; OUT.E = __E; OUT.S = S; OUT.E2 = E2;
`;

// an audio context that takes any call and does nothing
const nothing = () => new Proxy(function () {}, {
  get: (t, k) => (k === 'sampleRate' ? 48000 : k === 'currentTime' ? 0 : k === Symbol.toPrimitive ? () => 0 : k === 'getChannelData' ? () => new Float32Array(8) : nothing()),
  set: () => true, apply: () => nothing(), construct: () => nothing(),
});
const raw = [], NOW = {}, got = {};
vm.runInNewContext(src, { PICKS: picks, CTX: nothing(), REC: (name, args) => raw.push({ name, n: NOW.n, ...args }), NOW, OUT: got, Math, Float32Array, Map, Set, JSON, console });
const { SONG, E, S } = got;

const round = (x) => Math.round(x * 10000) / 10000;
const sxOf = (n) => SONG.bars[Math.min(SONG.total - 1, Math.floor(n / 16))].sx;
const beats = (n, seconds) => round(seconds / sxOf(n) / 4);
const parts = { lead: [], twin: [], dive: [], squeal: [], synthLead: [], chord: [], mute: [], bass: [], acid: [], pulse: [], drone: [],
  kick: [], snare: [], hat: [], openHat: [], tom: [], crash: [], wind: [], riser: [] };
const leadSeen = new Map();   // how many notes the lead has had in this sixteenth: the second is the twin guitar's
for (const e of raw) {
  const at = e.n / 4;
  if (e.name === 'pluck') {
    const o = e.o || {}, len = beats(e.n, Math.min(Math.max(e.dur, 0.04), 2.2));
    if (e.chain === E.lead) {
      if (o.rateTo) { parts.dive.push({ at, len, midi: e.midi, to: o.rateTo, hold: beats(e.n, o.rateAt || 0) }); continue; }
      const k = leadSeen.get(e.n) || 0; leadSeen.set(e.n, k + 1);
      (k ? parts.twin : parts.lead).push({ at, len, midi: e.midi, v: round(o.level), ...(o.vib ? { vib: true } : {}) });
    } else if (e.chain === E.rhy) (o.mute ? parts.mute : parts.chord).push({ at, len, midi: e.midi, v: round(o.level) });
    else throw new Error('a pluck into an amp this script does not know');
  } else if (e.name === 'voice') {
    const note = { at, len: beats(e.n, Math.max(e.dur, 0.04)), midi: e.midi, v: round(e.o.level) };
    if (e.dest === E.bassIn) parts.bass.push(note);
    else if (e.dest === E.synthIn) (e.o.q >= 8 ? parts.acid : parts.pulse).push({ ...note, ...(e.o.q >= 8 ? { open: round((e.o.peak - 500) / 3400) } : { accent: e.o.peak > 3000 }) });
    else throw new Error('a synth voice into a row this script does not know');
  } else if (e.name === 'synthLead') parts.synthLead.push({ at, len: beats(e.n, e.dur), midi: e.midi, v: round(e.v) });
  else if (e.name === 'squeal') parts.squeal.push({ at, len: beats(e.n, 1.0), midi: e.midi });
  else if (e.name === 'drone') parts.drone.push({ at, len: beats(e.n, e.dur), midi: got.E2 + 12, v: round(e.v) });
  else if (e.name === 'hat') (e.open ? parts.openHat : parts.hat).push({ at, v: round(e.v) });
  else if (e.name === 'tom') parts.tom.push({ at, v: round(e.v), hz: e.f });
  else if (e.name === 'crash') parts.crash.push({ at, v: round(e.v), len: beats(e.n, e.len) });
  else if (e.name === 'wind' || e.name === 'riser') parts[e.name].push({ at, len: beats(e.n, e.dur), v: round(e.v) });
  else parts[e.name].push({ at, v: round(e.v) });
}

const tempo = [];
SONG.bars.forEach((b, i) => { if (!tempo.length || tempo[tempo.length - 1].bpm !== b.bpm) tempo.push({ bar: i, at: i * 4, bpm: b.bpm }); });
const song = {
  from: 'docs/music/level-2/song.html',
  script: crypto.createHash('sha1').update(html.slice(from, to)).digest('hex').slice(0, 12),
  settings: S,
  bars: SONG.total, beats: SONG.total * 4, seconds: round(SONG.dur), tempo,
  barSeconds: SONG.barT.map(round),
  sections: SONG.sections.map((s) => ({ id: s.id, name: s.name, bar: s.start, bars: s.bars, at: s.start * 4 })),
  chords: SONG.bars.map((b) => b.root),
  amber: SONG.pieces.map((p) => ({ at: p.n / 4, lane: p.lane, kind: p.kind, ...(p.inst ? { inst: p.inst } : {}) })),
  parts,
};

const count = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v.length]));
console.log(`${song.bars} bars, ${song.seconds} s, tempo ${tempo.map((t) => `${t.bpm} from bar ${t.bar + 1}`).join(', ')}`);
console.log(song.sections.map((s) => `${s.name} ${s.bar + 1}-${s.bar + s.bars}`).join(' | '));
console.log(JSON.stringify(count));
if (!process.argv.includes('--print')) {
  fs.writeFileSync(OUT, JSON.stringify(song).replace(/("(?:parts|amber|sections|tempo|chords|barSeconds|settings)":)/g, '\n$1').replace(/("(?:[a-zA-Z]+)":\[\{"at")/g, '\n $1') + '\n');
  console.log(`wrote ${path.relative(process.cwd(), OUT)} (${Math.round(fs.statSync(OUT).size / 1024)} KB), from script ${song.script}`);
}
