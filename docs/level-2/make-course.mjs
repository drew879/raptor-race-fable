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

const one = (v) => JSON.stringify(v);
const list = (a) => `[\n${a.map((v) => '  ' + one(v)).join(',\n')}\n ]`;
fs.writeFileSync(path.join(HERE, 'course.json'), `{\n${Object.entries(course).map(([k, v]) => ` ${one(k)}: ${Array.isArray(v) && typeof v[0] === 'object' ? list(v) : one(v)}`).join(',\n')}\n}\n`);
const n = (k) => course.pieces.filter((p) => p.kind === k).length;
console.log(`${course.sections.map((s) => `${s.name} ${course.barM[s.bar]}-${course.barM[s.bar + s.bars]} m`).join(' | ')}`);
console.log(`${course.seconds} s, ${course.meters} m; ${SONG.amber} pieces, ${n('find')} finds, ${course.jumps.length} jumps, ${course.slides.length} slides, ${course.rocks.length} rocks`);
