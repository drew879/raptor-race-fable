#!/usr/bin/env node
// Level 2, the Gobi: the course, taken from the song page Drew played and signed off
// (docs/music/level-2/song.html). The page works out where every piece of amber, jump, arch and
// rock goes from the tune itself, so nothing is laid out again here: this runs the page's own
// compile() on Drew's picks and writes down the answer.
//
//     node docs/level-2/make-course.mjs        (writes course.json beside this file)
//
// Every place is given twice: `t`, seconds from the top of the song, and `m`, meters along the
// ground. Lanes are -1 (left), 0, 1 (right). The stalk's beats are 3 m apart, the last run's 5 m,
// the rest 4 m, so meters and beats are not one knob here as they are in level 1.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const html = fs.readFileSync(path.join(ROOT, 'docs/music/level-2/song.html'), 'utf8');
const from = html.indexOf("<script>\n'use strict';");
const to = html.indexOf('// ------------------------------------------------------------------ the instruments');
const end = html.indexOf('// ------------------------------------------------------------------ the transport');
if (from < 0 || to < 0 || end < 0) throw new Error('song.html has changed shape');

// the recorded parts were made from this same script (music/ableton/level-2/extract.mjs): make sure it still is
const script = crypto.createHash('sha1').update(html.slice(from, end)).digest('hex').slice(0, 12);
const recorded = JSON.parse(fs.readFileSync(path.join(ROOT, 'music/ableton/level-2/song.json'), 'utf8'));
if (recorded.script !== script) throw new Error(`the song page (${script}) has moved on from the recorded parts (${recorded.script}): run extract.mjs and render them again`);

const picks = JSON.parse(fs.readFileSync(path.join(ROOT, 'music/ableton/level-2/picks.json'), 'utf8')).settings;
const src = html.slice(from + '<script>'.length, to) + `
(function lay(to, from) { for (const k in from) { if (from[k] && typeof from[k] === 'object') lay(to[k], from[k]); else to[k] = from[k]; } })(S, PICKS);
compile(); OUT.SONG = SONG; OUT.tAt = tAt; OUT.mAt = mAt;`;
const OUT = {};
vm.runInNewContext(src, { PICKS: picks, OUT, Math, Map, Set, JSON, console });
const { SONG, tAt, mAt } = OUT;

const r3 = (x) => Math.round(x * 1000) / 1000;
const at = (n) => ({ t: r3(tAt(n)), m: r3(mAt(n)) }); // n: sixteenths from the top
const course = {
  from: 'docs/music/level-2/song.html',
  script,
  seconds: r3(SONG.dur),
  meters: r3(SONG.barM[SONG.total]),
  sections: SONG.sections.map((s) => ({ id: s.id, name: s.name, bar: s.start, bars: s.bars })),
  barT: SONG.barT.map(r3),
  barM: SONG.barM.map(r3),
  /** kind: amber, run (over a jump, \`up\` how high in the arc), land, find. synth: the canyon synth plays it, not the guitar. */
  pieces: SONG.pieces.map((p) => ({ ...at(p.n), lane: p.lane, kind: p.kind, ...(p.kind === 'run' ? { up: r3(p.up) } : {}), ...(p.inst === 'synth' ? { synth: true } : {}) })),
  /** off: the beat the jump takes off on. The log itself is at t and m. */
  jumps: SONG.jumps.map((j) => ({ off: r3(tAt(j.g * 2)), ...at(j.g * 2 + 2) })),
  slides: SONG.slides.map((s) => ({ in: at(s.g * 2), out: at((s.g + s.len) * 2 - 2) })),
  rocks: SONG.rocks.map((r) => ({ ...at(r.g * 2), lanes: [...r.lanes] })),
};

// ---- what has to be true of it
const ok = (cond, what) => { if (!cond) throw new Error(`course check: ${what}`); };
ok(course.pieces.filter((p) => p.kind !== 'find').length === SONG.amber, 'every piece counted');
ok(Math.abs(course.seconds - recorded.seconds) < 0.002, 'as long as the recording');
ok(course.pieces.length === recorded.amber.length, 'the same pieces as the recording');
for (const r of course.rocks) ok(!course.pieces.some((p) => Math.abs(p.t - r.t) < 0.01 && r.lanes.includes(p.lane)), `a rock on the path at ${r.t}s`);
for (let i = 1; i < course.pieces.length; i++) {
  const a = course.pieces[i - 1], b = course.pieces[i];
  ok(b.t > a.t, 'pieces in order');
  if (a.lane !== b.lane) ok(b.t - a.t > 0.4, `room to swipe at ${b.t}s (${r3(b.t - a.t)}s)`);
}

// ---- the middle, made harder (2026-12-16)
// Drew on the first rough level: the middle "was fine speed wise but just felt too easy". The song is
// fixed, so not a note, jump, slide or find is moved: the amber only changes lanes more often, some of
// the time partway along a line, which is a swipe on the beat. The game can play either (the pause
// sheet's "Middle"). One string a bar, sixteen sixteenths, the lane each piece is in.
const HARDER = {
  8: '..M.M.M.M.M.M.M.', 9: '..L.L.L.M.M.MMMM', 10: 'M.M.M.M.R.R.R.R.', 11: '..M.M.M.M.L.L.L.',
  12: '..M.M.M.R.R.R.R.', 13: '..M.M.M.........', 14: '..L.L.L.M.M.M.M.', 15: '..R.R.R.R.R.RRRR',
  16: 'R.R.R.R...M.M.M.', 17: '..L.L.L.....M...', 18: '..L.L.L...M.M.M.', 19: '..R.R.R.R.R.RRRR',
  28: 'L.L.L.L.M.M.M.M.', 29: '..R.R.R.........', 30: '..M.M.M.M.L.L.L.', 31: '..M.M.M.R.R.RRRR',
  32: 'R.R.R.R.M.M.M.M.', 33: '..L.LLLLL.L.L.L.', 34: '..M.M.M.M.R.R.R.', 35: '..M.M.M.M.M.MMMM',
  36: 'M.M.M.M.L.L.L.L.', 37: '..M.M.M.........', 38: '..L.L.L.L...M...', 39: '..R.R.R.M.M.MMMM',
  40: 'M.M.M.M.R.R.R.R.', 41: '..M.M.M.........', 42: '..L.LLLLL.L.L.L.', 43: '..M.M.M.R.R.R.R.',
};
{
  const lanes = course.pieces.map((p) => p.lane);
  const where = SONG.pieces.map((p) => [Math.floor(p.n / 16), p.n % 16]);
  for (const [bar, line] of Object.entries(HARDER)) {
    const here = where.map(([b], i) => [b, i]).filter(([b]) => b === Number(bar)).map(([, i]) => i);
    ok(line.replace(/\./g, '').length === here.length && here.every((i) => line[where[i][1]] !== '.'), `bar ${bar}: a lane for every piece and no more`);
    for (const i of here) lanes[i] = 'LMR'.indexOf(line[where[i][1]]) - 1;
  }
  const busy = (n) => SONG.jumps.some((j) => n > j.g * 2 - 3 && n < j.g * 2 + 6) || SONG.slides.some((s) => n > s.g * 2 - 3 && n < (s.g + s.len) * 2 + 1);
  const rocks = SONG.rocks.filter((r) => !(Math.floor(r.g / 8) in HARDER)).map((r) => ({ n: r.g * 2, lanes: [...r.lanes] }));
  let swipes = 0, quick = 0, count = 0;
  for (let i = 1; i < lanes.length; i++) {
    if (lanes[i] === lanes[i - 1]) continue;
    const n = SONG.pieces[i].n, gap = tAt(n) - tAt(SONG.pieces[i - 1].n);
    ok(Math.abs(lanes[i] - lanes[i - 1]) === 1 || gap > 0.6, `harder: one lane at a time in bar ${where[i][0]}`);
    ok(gap > 0.2, `harder: room to swipe in bar ${where[i][0]}`);
    if (!(where[i][0] in HARDER)) continue;
    swipes++;
    if (gap < 0.4) quick++;
    if (SONG.pieces[i].kind === 'find') continue;
    // a rock in the lane just left, beside the first piece after the swipe, or the second if the swipe had only a beat's half
    const at = gap < 0.4 ? n + 2 : n;
    if (busy(at) || ++count % 4 === 0) continue;
    const third = [-1, 0, 1].filter((l) => l !== lanes[i] && l !== lanes[i - 1]);
    rocks.push({ n: at, lanes: count % 4 === 3 ? [lanes[i - 1], ...third] : [lanes[i - 1]] });
  }
  rocks.sort((a, b) => a.n - b.n);
  for (const r of rocks) SONG.pieces.forEach((p, i) => ok(Math.abs(p.n - r.n) > 1 || !r.lanes.includes(lanes[i]), `harder: a rock on the path in bar ${Math.floor(r.n / 16)}`));
  course.harder = { lanes, rocks: rocks.map((r) => ({ ...at(r.n), lanes: r.lanes })) };
  console.log(`harder middle: ${swipes} swipes, ${quick} of them inside a line, ${rocks.length} rocks in all`);
}

// ---- rests the song page didn't have
// In the first sprint, after the first slide, Drew heard the guitar pause on the second piece in the right
// lane. It was a note the sampled guitar couldn't play, but he liked the pause there: so it is a rest, and
// has no amber (2026-12-16). The recording is silent there too (REST in music/ableton/level-2/cut_game.py).
// In beats from the top.
const REST = [61];
for (const beat of REST) {
  const i = SONG.pieces.findIndex((p) => p.n === beat * 4);
  ok(i >= 0 && course.pieces[i].kind === 'amber', `a piece to take out at beat ${beat}`);
  SONG.pieces.splice(i, 1);
  course.pieces.splice(i, 1);
  course.harder.lanes.splice(i, 1);
}

// ---- the canyon's synth phrase, as Drew and Aidan changed it in Live (2026-12-19)
// They rewrote the four bars by hand in the editing set: an octave down, four notes added, two taken out
// (music/ableton/level-2/synth-edit.json, read from the set by make_take_set.py; the recording is their take).
// The violet pieces follow: a piece whose note is gone goes too. A note that is new gets no piece where one
// can't be: in beats from the top,
const QUIET = {
  150: 'the slide under the arch starts here, and slides have no amber',
  154.5: 'the hidden find is on beat 4 with no room to swipe to it and back. Drew: "Notes only"',
  155: 'the hidden find is here',
  155.5: 'as 154.5',
};
{
  const edit = JSON.parse(fs.readFileSync(path.join(ROOT, 'music/ableton/level-2/synth-edit.json'), 'utf8'));
  const played = new Set(edit.notes.map((n) => Math.round(n.at * 4)));
  const first = edit.startBeat * 4, last = first + edit.bars * 16;
  ok(SONG.pieces.every((p) => (p.inst === 'synth') === (p.n >= first && p.n < last) || p.kind === 'find'), 'the synth has bars 37 to 40 and nothing else');
  let gone = 0;
  for (let i = SONG.pieces.length - 1; i >= 0; i--) {
    const p = SONG.pieces[i];
    if (p.inst !== 'synth' || played.has(p.n)) continue;
    ok(p.kind === 'amber', `only plain pieces are taken out (beat ${p.n / 4})`);
    SONG.pieces.splice(i, 1);
    course.pieces.splice(i, 1);
    course.harder.lanes.splice(i, 1);
    gone++;
  }
  const quiet = [...played].filter((n) => !SONG.pieces.some((p) => p.n === n && p.inst === 'synth'));
  for (const n of quiet) ok(n / 4 in QUIET, `a new note at beat ${n / 4} with no piece and no reason: lay one or say why not`);
  for (const lanes of [course.pieces.map((p) => p.lane), course.harder.lanes]) {
    for (let i = 1; i < lanes.length; i++) ok(lanes[i] === lanes[i - 1] || course.pieces[i].t - course.pieces[i - 1].t > 0.2, 'still room to swipe');
  }
  console.log(`the synth's phrase from Live (saved ${edit.saved}): ${edit.notes.length} notes, ${gone} pieces taken out, ${quiet.length} notes with no piece`);
}

const one = (v) => JSON.stringify(v);
const list = (a) => `[\n${a.map((v) => '  ' + one(v)).join(',\n')}\n ]`;
fs.writeFileSync(path.join(HERE, 'course.json'), `{\n${Object.entries(course).map(([k, v]) => ` ${one(k)}: ${Array.isArray(v) && typeof v[0] === 'object' ? list(v) : one(v)}`).join(',\n')}\n}\n`);
const n = (k) => course.pieces.filter((p) => p.kind === k).length;
console.log(`${course.sections.map((s) => `${s.name} ${course.barM[s.bar]}-${course.barM[s.bar + s.bars]} m`).join(' | ')}`);
console.log(`${course.seconds} s, ${course.meters} m; ${course.pieces.filter((p) => p.kind !== 'find').length} pieces, ${n('find')} finds, ${course.jumps.length} jumps, ${course.slides.length} slides, ${course.rocks.length} rocks`);
