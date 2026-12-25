#!/usr/bin/env node
// The song page's extra sounds, cut from the Chase Strings recording so that they are real
// instruments and not a synth's copy of one. Writes docs/music/level-1/extra/*.m4a (small, in git).
//
//     node docs/music/level-1/make-extra.mjs
//
// It needs ffmpeg and afconvert, and Live's last export of single tracks in
// music/ableton/exports/final (65 MB, on this Mac only, not in git).
//
//   cello-dip-0 .. cello-dip-7   The recorded cellos' note of each bar of the loop (the bar's bass note, the body and
//                                "the start of each note" tracks moved by their track delays as cut_layers.py moves
//                                them), bent afterwards so it dips to the scale note under it and comes back, its
//                                bottom rolled off under 160 Hz, and all eight set to one loudness above 400 Hz.
//   violin-high                  The recorded violin's tune from the last beat of the loop's fourth bar to the end of
//                                its sixth, an octave up. A SKETCH: the octave is made by stretching the recording
//                                and playing it back at double speed, which is not a violin playing an octave higher.
//
// Each file starts LEAD seconds before its beat, so a note's rise is not cut off.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const FINAL = path.join(ROOT, 'music/ableton/exports/final');
const OUT = path.join(HERE, 'extra');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-extra-'));
const SR = 48000;
fs.mkdirSync(OUT, { recursive: true });

const ff = (args, opts = {}) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 30, ...opts });
/** A stretch of a sound file as two channels of floats at 48 kHz. */
function read(file, start, seconds) {
  // (cut after decoding, to the sample: seeking in an AAC file lands a few hundredths of a second out)
  const raw = ff(['-i', file, '-af', `atrim=start=${start.toFixed(6)}:end=${(start + seconds).toFixed(6)},asetpts=PTS-STARTPTS`, '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-']);
  const all = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength >> 2), n = all.length >> 1;
  const L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = all[2 * i]; R[i] = all[2 * i + 1]; }
  return [L, R];
}
/** Two channels of floats to an AAC file, the way cut_layers.py encodes the game's layers. */
function write(name, [L, R], gain) {
  const raw = Buffer.alloc(L.length * 8);
  for (let i = 0; i < L.length; i++) { raw.writeFloatLE(L[i] * gain, i * 8); raw.writeFloatLE(R[i] * gain, i * 8 + 4); }
  const wav = path.join(TMP, name + '.wav');
  ff(['-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', '-', '-ar', '44100', '-c:a', 'pcm_s24le', wav], { input: raw });
  const out = path.join(OUT, name + '.m4a');
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '128000', '-q', '127', wav, out]);
  return fs.statSync(out).size;
}
const peak = (chs) => { let p = 0; for (const c of chs) for (let i = 0; i < c.length; i++) p = Math.max(p, Math.abs(c[i])); return p; };
function fades(chs, fin, fout) {
  for (const c of chs) {
    const a = Math.round(fin * SR), b = Math.round(fout * SR);
    for (let i = 0; i < a; i++) c[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / a);
    for (let i = 0; i < b; i++) c[c.length - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / b);
  }
  return chs;
}

// ---------------------------------------------------------------- the cellos' note of each bar, dipping in key
const LEAD = 0.05, NOTE = 0.8;
// The loop's eight bass notes and the scale each bar runs on (LOOP and SCALES in song.html).
const ROOTS = [37, 33, 42, 44, 37, 33, 38, 44];
const MIN = [1, 3, 4, 6, 8, 9, 11], HARM = [1, 3, 4, 6, 8, 9, 0], DARK = [1, 2, 4, 6, 8, 9, 11];
const SCALES = [MIN, MIN, MIN, HARM, MIN, MIN, DARK, HARM];
/** How far under a bar's bass note the next note of its scale is, in semitones. */
export const under = (lb) => { let d = 1; while (!SCALES[lb].includes((ROOTS[lb] - d + 120) % 12)) d++; return d; };
// The page's Dip (slideFx in song.html): [seconds after the beat, share of the dip]. Eased from point to point.
const DIP = [[0, 0], [0.05, 0], [0.27, 1], [0.5, 0]];
const dipAt = (t) => {
  let k = 0; while (k + 1 < DIP.length && DIP[k + 1][0] <= t) k++;
  const a = DIP[k], b = DIP[k + 1]; if (!b) return a[1];
  return a[1] + (b[1] - a[1]) * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])))));
};
/** Play `chs` back with its pitch following `semis(seconds)`: a little slower where it is lower, as a real slide of the hand is not, but over half a second nobody could tell. */
function bend(chs, semis, seconds) {
  const n = Math.round(seconds * SR), out = chs.map(() => new Float32Array(n));
  let pos = 0;
  for (let i = 0; i < n; i++) {
    const j = Math.floor(pos), f = pos - j;
    for (let c = 0; c < chs.length; c++) {
      const x = chs[c], p0 = x[Math.max(0, j - 1)] || 0, p1 = x[j] || 0, p2 = x[j + 1] || 0, p3 = x[j + 2] || 0;
      // (a cubic through four points: plenty for a cello's note at 48 kHz)
      out[c][i] = p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
    }
    pos += Math.pow(2, semis(i / SR) / 12);
  }
  return out;
}
/** A second-order high-pass, in place. */
function highpass(x, hz) {
  const w = (2 * Math.PI * hz) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * Math.SQRT1_2);
  const b0 = (1 + c) / 2, b1 = -(1 + c), a0 = 1 + al, a1 = -2 * c, a2 = 1 - al, y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = (b0 * x[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
const rms = (x, from, to) => { let sum = 0; const a = Math.round(from * SR), b = Math.round(to * SR); for (let i = a; i < b; i++) sum += x[i] * x[i]; return Math.sqrt(sum / (b - a)); };
const sizes = {};
{
  // The second time through the loop, beat 3 of each bar: the note before it is the same note, so nothing of another chord rings under it.
  const tracks = [['Chase Strings check Cellos.flac', -0.12], ['Chase Strings check Cellos (the start of each note).flac', -0.07]];
  const notes = [];
  for (let lb = 0; lb < 8; lb++) {
    const T = (32 + lb * 4 + 2) * 0.5, mix = [new Float32Array(0), new Float32Array(0)];
    for (const [file, delay] of tracks) {
      const part = read(path.join(FINAL, file), T - delay - LEAD, NOTE + LEAD + 0.1);
      for (let c = 0; c < 2; c++) { if (!mix[c].length) mix[c] = new Float32Array(part[c].length); for (let i = 0; i < Math.min(mix[c].length, part[c].length); i++) mix[c][i] += part[c][i]; }
    }
    const d = under(lb);
    // These cellos play the bass note where a bass would (A1 to G sharp 2), and most of that sound is under 200 Hz:
    // a phone's speaker plays none of it, and through headphones it swamped the band (the low A added 4 dB to the
    // whole mix). So the bottom is rolled off under 160 Hz, as a phone does anyway, and what is left is the cellos'
    // own upper tones. Then each note is set to the same loudness above 400 Hz over the slide's 400 ms, so a slide
    // on the A chord is as plain to hear as one on G sharp.
    const cut = bend(mix, (t) => -d * dipAt(t - LEAD), NOTE + LEAD).map((c) => highpass(c, 160));
    const heard = rms(highpass(cut[0], 400), LEAD, LEAD + 0.4);
    notes.push(fades(cut.map((c) => c.map((v) => v / heard)), 0.012, 0.25));
  }
  const top = Math.max(...notes.map(peak)), gain = 0.7 / top;
  notes.forEach((chs, lb) => { sizes[`cello-dip-${lb}`] = write(`cello-dip-${lb}`, chs, gain); });
  console.log(`cellos: dips of ${[0, 1, 2, 3, 4, 5, 6, 7].map(under).join(', ')} semitones; peaks ${notes.map((chs) => (peak(chs) * gain).toFixed(2)).join(', ')}`);
}

// ---------------------------------------------------------------- the violin's tune an octave up (a sketch)
{
  // The game's own tune layer: a quarter second of padding, then the sixteen seconds of the loop.
  const tune = path.join(ROOT, 'public/music/chase/tune.m4a'), PAD = 0.25, from = 7.5, to = 12.0, HEAD = 0.1, TAIL = 0.5;
  const wav = path.join(TMP, 'high.wav');
  // (stretched to twice as long at the same pitch, then played back twice as fast: the length it began with, an octave up)
  ff(['-i', tune, '-af', `atrim=start=${(PAD + from - HEAD).toFixed(6)}:end=${(PAD + to + TAIL).toFixed(6)},asetpts=PTS-STARTPTS,atempo=0.5,asetrate=88200,aresample=48000`, '-ar', String(SR), '-ac', '2', wav]);
  const seconds = to - from + HEAD + TAIL, got = read(wav, 0, seconds), was = read(tune, PAD + from - HEAD, seconds);
  // The stretch eats a few hundredths of a second off the front. Find how many by laying the two loudness curves over
  // each other (a millisecond at a time), and put them back, so the octave sits exactly on the tune it doubles.
  const curve = (x) => { const w = SR / 1000, e = new Float32Array(Math.floor(x.length / w)); for (let i = 0; i < e.length; i++) { let sum = 0; for (let k = 0; k < w; k++) sum += x[i * w + k] ** 2; e[i] = Math.sqrt(sum / w); } return e; };
  const a = curve(was[0]), b = curve(got[0]);
  let early = 0, best = -Infinity;
  for (let d = 0; d <= 120; d++) { let dot = 0, na = 0, nb = 0; for (let i = 0; i + 120 < a.length && i < b.length; i++) { dot += a[i + d] * b[i]; na += a[i + d] ** 2; nb += b[i] ** 2; } const v = dot / Math.sqrt(na * nb); if (v > best) { best = v; early = d; } }
  const n = Math.round(seconds * SR), pad = Math.round(early * SR / 1000);
  const chs = fades(got.map((c) => { const out = new Float32Array(n); out.set(c.subarray(0, Math.max(0, n - pad)), pad); return out; }), 0.03, 0.4);
  sizes['violin-high'] = write('violin-high', chs, 1);
  console.log(`violin-high: ${(chs[0].length / SR).toFixed(3)} s, its first beat ${HEAD} s in (the stretch had come out ${early} ms early, put back)`);
}
console.log(Object.entries(sizes).map(([k, v]) => `${k} ${(v / 1024).toFixed(1)} KB`).join(', '));
fs.rmSync(TMP, { recursive: true, force: true });
