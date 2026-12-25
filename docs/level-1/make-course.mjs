#!/usr/bin/env node
// Level 1 rebuilt on its song: the layout, taken from the song page Drew and Aidan played and
// picked from (docs/music/level-1/song.html). The page works out where every piece of amber, jump,
// slide and boulder goes from the tune itself, so nothing is laid out again here: this runs the
// page's own compile() on its opening settings (DEFAULTS, which are Drew's picks of 2026-12-25)
// and writes down the answer.
//
//     node docs/level-1/make-course.mjs        (writes song-course.json beside this file)
//
// A place is given three ways: `n`, sixteenths from the top of the song; `t`, seconds; `m`, meters
// along the ground from where the chase begins. Lanes are -1 (left), 0, 1 (right). The beats are
// 4 m apart as far as bar 32 and 5 m apart from bar 33 on, at the same tempo, so meters and beats
// are not one number here as they were in the level 1 the game had before (course.mjs).
//
// What the game does with it (which obstacle stands where, the slopes, the hints) is in
// song-course.mjs. Nothing is written if a check below fails.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const html = fs.readFileSync(path.join(ROOT, 'docs/music/level-1/song.html'), 'utf8');
const from = html.indexOf("<script>\n'use strict';");
const to = html.indexOf('// ------------------------------------------------------------------ the instruments');
if (from < 0 || to < 0) throw new Error('song.html has changed shape');
const script = crypto.createHash('sha1').update(html.slice(from, to)).digest('hex').slice(0, 12);

const src = html.slice(from + '<script>'.length, to) + `
compile(); Object.assign(OUT, { SONG, tAt, mAt, wants, S, SECTIONS, ISLAND, FORK, FAN, LEVEL, LOOP, SCALES, THEMES });`;
const OUT = {};
vm.runInNewContext(src, { OUT, Math, Map, Set, JSON, console });
const { SONG, tAt, mAt, wants, S, SECTIONS, ISLAND, FORK, FAN } = OUT;

// On the island's easy side the page lays a piece on every beat and another on every landing, and
// three landings fall on a beat: two pieces on one spot, playing one note twice. The game lays one
// there (the landing's), so the easy side has three pieces fewer than the page counted.
{
  const doubled = SONG.pieces.filter((p) => p.kind === 'amber' && p.route === 'R' && SONG.pieces.some((q) => q !== p && q.kind === 'land' && q.route === 'R' && q.n === p.n));
  if (doubled.length !== 3) throw new Error(`expected three doubled pieces on the easy side, found ${doubled.length}`);
  for (const p of doubled) SONG.pieces.splice(SONG.pieces.indexOf(p), 1);
  SONG.amberRight -= doubled.length;
}

const r3 = (x) => Math.round(x * 1000) / 1000;
const at = (n) => ({ n, t: r3(tAt(n)), m: r3(mAt(n)) }); // n: sixteenths from the top
const side = (route) => (route ? { route } : {});

const course = {
  from: 'docs/music/level-1/song.html',
  script,
  /** The page's settings this was laid out on: its own opening ones. */
  picks: { run: S.run, land: S.land, slide: S.slide, slideOn: S.slideOn, slideFar: S.slideFar, jump: S.jump, violin: S.violin, pulse: S.pulse, homePace: S.homePace, hard: S.hard, cross: S.cross, sec: S.sec },
  seconds: r3(SONG.dur),
  meters: r3(SONG.barM[SONG.total]),
  /** Pieces of amber on each way round the island (finds and the leaf not counted). */
  amber: { left: SONG.amber, right: SONG.amberRight },
  sections: SONG.sections.map((s) => ({ id: s.id, name: s.name, bar: s.start, bars: s.bars, tune: S.sec[s.id].hook, band: S.sec[s.id].band })),
  /** A bar: where it starts, how far apart its beats are, its section, the chord under it, and which parts of the band play it. */
  bars: SONG.bars.map((b) => {
    const w = wants(b);
    return { i: b.i, t: r3(SONG.barT[b.i]), m: r3(SONG.barM[b.i]), stride: b.stride, sec: b.sec, loop: b.lb, level: b.level, root: b.root, chord: b.chord, parts: Object.keys(w).filter((k) => w[k]) };
  }),
  /**
   * kind: amber, run (over a jump, `up` how high in the arc), land, row (one of three the fans sweep),
   * leaf (the golden one), find. route: L or R for a piece on one side of the island only.
   * snd is what it plays: a note (`midi` as it sounds, `dur16` sixteenths until the next piece of
   * its line), one of a fan's row (`g` the eighth, `third` 0 to 2), the leaf's run or a find's bells.
   */
  pieces: SONG.pieces.map((p) => ({ ...at(p.n), lane: p.lane, kind: p.kind, ...(p.up != null ? { up: r3(p.up) } : {}), ...side(p.route), snd: p.snd })),
  /** off: where the jump takes off. The log itself is at n, t and m, and the landing two sixteenths on. */
  jumps: SONG.jumps.filter((j) => !j.dive).map((j) => ({ off: at(j.g * 2), ...at(j.g * 2 + 2), land: at(j.g * 2 + 4), lane: j.lane, ...side(j.route) })),
  /** The dive at the edge: the swipe on the last beat, the catch where bar 41 would begin. */
  dive: { off: at(SONG.jumps.find((j) => j.dive).g * 2), ...at(SONG.total * 16) },
  /** swipe: the beat the swipe down falls on. The trunk stands at n, t and m, an eighth further on. */
  slides: SONG.slides.map((s) => ({ swipe: at(s.g * 2), ...at(s.g * 2 + 2), lane: s.lane, ...side(s.route) })),
  /** Something standing in the lane just left, beside the first piece after a swipe. */
  rocks: SONG.rocks.map((r) => ({ ...at(r.g * 2), lanes: [...r.lanes], sec: r.sec })),
  finds: SONG.finds.map((p) => ({ ...at(p.n), lane: p.lane, ...(p.up ? { high: true } : {}), ...side(p.route) })),
  /** A swipe sideways: `rest` is the eighth with no note, where it is made; the piece it is for is at n, t and m. */
  swipes: SONG.swipes.filter((s) => s.at != null).map((s) => ({ ...at(s.at * 2), rest: at(s.g * 2), from: s.from, to: s.to, sec: s.sec, ...(s.find ? { find: true } : {}), ...(s.forced ? { forced: true } : {}) })),
  /** The island: where the middle lane is rock, and the stretch where a piece belongs to one side or the other. */
  island: { from: at(ISLAND[0] * 2), to: at(ISLAND[1] * 2 + 2), pieces: [at(FORK[0] * 2), at(FORK[1] * 2)] },
  /** The golden leaf, and the rows the fans sweep, first and last. */
  fan: { leaf: at((FAN[0] - 2) * 2), from: at(FAN[0] * 2), to: at(FAN[1] * 2) },
  hints: SECTIONS.filter((d) => d.hint).map((d) => ({ ...at(Math.round((d.start + d.hint[0]) * 16)), text: d.hint[1], sec: d.id })),
};

// ---------------------------------------------------------------- what has to be true of it
const fail = [];
const ok = (cond, what) => { if (!cond) fail.push(what); };
const P = course.pieces;
const barOf = (n) => Math.min(SONG.total - 1, Math.floor(n / 16));

// the numbers Drew's picks came to on the page (docs/NOTES.md, "Built")
ok(course.seconds === 80 && course.meters === 672, `80 s and 672 m (${course.seconds} s, ${course.meters} m)`);
// (328 and 304, with 21 jumps and 13 slides, until the slide in bar 19 became a jump at Drew's word on 2026-12-25: a jump has two pieces more than the stretch it stands on)
ok(course.amber.left === 330 && course.amber.right === 306, `330 pieces going left and 306 going right, which is the page's 309 less the three doubled ones (${course.amber.left}, ${course.amber.right})`);
// (15 boulders before Windfall was made to hold its lane, which took one swipe and its boulder away)
ok(course.jumps.length === 22 && course.slides.length === 12 && course.rocks.length === 14 && course.finds.length === 3, `22 jumps, 12 slides, 14 boulders, 3 finds (${course.jumps.length}, ${course.slides.length}, ${course.rocks.length}, ${course.finds.length})`);
ok(course.bars.every((b) => b.stride === (b.i < 32 ? 4 : 5)), 'beats 4 m apart to bar 32 and 5 m from bar 33');
ok(course.bars.every((b) => b.parts.includes('tune') === (b.i >= 32)), 'the violin waits for bar 33');

// every note in its bar's scale and in the range the amber's voice was picked for
for (const p of P) {
  if (p.snd.type !== 'note') continue;
  const b = SONG.bars[barOf(p.n)], m = p.snd.midi;
  // (a landing's note belongs to the bar it lands in, which is this one; a piece over a jump may be a step of the scale between two of the tune's notes)
  ok(b.scale.includes(m % 12) || b.chord.includes(m % 12) || SONG.bars[Math.max(0, b.i - 1)].scale.includes(m % 12), `a note off its bar's scale in bar ${b.i + 1} (${m})`);
  ok(m >= 68 && m <= 92, `a note out of range in bar ${b.i + 1} (${m})`);
}

// each way through: pieces in order, one lane at a time, room to swipe
const way = (route) => P.filter((p) => (!p.route || p.route === route) && p.kind !== 'row' && p.kind !== 'leaf');
for (const route of ['L', 'R']) {
  const line = way(route);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    ok(b.n > a.n, `pieces in order (${route}, bar ${barOf(b.n) + 1})`);
    if (a.lane === b.lane) continue;
    // (coming out of the fan the rows are in every lane: the line picks up from the middle)
    ok(Math.abs(a.lane - b.lane) === 1, `one lane at a time (${route}, bar ${barOf(b.n) + 1})`);
    ok(b.t - a.t >= 0.25 - 1e-6, `room to swipe (${route}, bar ${barOf(b.n) + 1}: ${r3(b.t - a.t)} s)`);
  }
}
// the island is entered from the middle with a beat to get across, and left the same way
{
  const before = P.filter((p) => p.n < course.island.pieces[0].n).pop();
  const firstIn = P.filter((p) => p.route).map((p) => p.n).sort((a, b) => a - b)[0];
  ok(before.lane === 0, 'the line is in the middle before the island');
  ok(firstIn - before.n >= 4 && course.island.from.n > firstIn, `a beat to pick a side, and the rock begins after the first piece of each side`);
  ok(P.filter((p) => p.route === 'L').every((p) => p.lane === -1) && P.filter((p) => p.route === 'R').every((p) => p.lane === 1), 'left of the island is the left lane, right the right');
  const after = P.find((p) => p.n > course.island.pieces[1].n);
  ok(after.lane === 0 && after.n - course.island.to.n >= 4, 'a beat to get back to the middle after the island');
}
// boulders: never on a piece, by the island or in the fan
for (const r of course.rocks) {
  ok(!P.some((p) => Math.abs(p.n - r.n) <= 1 && r.lanes.includes(p.lane)), `a boulder on a piece in bar ${barOf(r.n) + 1}`);
  ok(r.n < course.island.pieces[0].n - 8 || r.n > course.island.to.n + 8, `a boulder by the island in bar ${barOf(r.n) + 1}`);
  ok(r.n < course.fan.leaf.n - 8 || r.n > course.fan.to.n + 8, `a boulder in the fan in bar ${barOf(r.n) + 1}`);
  ok(r.lanes.length < 3, `a boulder row with no way past in bar ${barOf(r.n) + 1}`);
}
// moves: never two under 0.42 s apart on either way through
for (const route of ['L', 'R']) {
  const mine = (x) => !x.route || x.route === route;
  const moves = [
    ...course.jumps.filter(mine).map((j) => ({ t: j.off.t, what: 'jump' })),
    ...course.slides.filter(mine).map((s) => ({ t: s.swipe.t, what: 'slide' })),
    ...course.swipes.filter((s) => route === 'L' || s.n < course.island.pieces[0].n || s.n > course.island.to.n).map((s) => ({ t: s.rest.t, what: 'swipe' })),
  ].sort((a, b) => a.t - b.t);
  for (let i = 1; i < moves.length; i++) ok(moves[i].t - moves[i - 1].t >= 0.42 - 1e-6 || moves[i].what === moves[i - 1].what && moves[i].t === moves[i - 1].t, `two moves ${r3(moves[i].t - moves[i - 1].t)} s apart (${route}, ${r3(moves[i].t)} s)`);
}

// ---------------------------------------------------------------- a robot on a pretend clock
// The page's own rules (gameTick in song.html): a piece is had in its lane, on the ground or, over a
// jump, in the air; a log wants the runner up, a trunk wants it down, a boulder wants it elsewhere.
// It runs each way round the island, with the page's jump (five sixteenths) and the game's (0.56 s).
function robot(route, jumpLen, lazy = false) {
  const ev = [];
  P.forEach((q) => ev.push({ n: q.n, type: 'piece', q }));
  course.jumps.forEach((j) => ev.push({ n: j.n, type: 'log', j }));
  course.slides.forEach((s) => ev.push({ n: s.n, type: 'trunk', s }));
  course.rocks.forEach((r) => ev.push({ n: r.n, type: 'rock', r }));
  ev.push({ n: course.island.from.n, type: 'isle' }, { n: course.island.to.n, type: 'shore' }, { n: course.fan.to.n + 2, type: 'fold' }, { n: SONG.total * 16, type: 'catch' });
  ev.sort((a, b) => a.n - b.n || (a.type === 'isle' ? -1 : 0));
  // what the robot does, and when: every move on its beat
  const moves = [];
  const mine = (x) => !x.route || x.route === route;
  if (!lazy) {
    for (const s of course.swipes) {
      // the easy side: right where the line goes left, and back from the right
      const into = s.forced && s.to === -1 && s.n >= course.island.pieces[0].n && s.n <= course.island.to.n;
      const inside = !into && s.n > course.island.pieces[0].n && s.n <= course.island.pieces[1].n;
      if (route === 'R' && inside) continue;
      const out = s.forced && s.from === -1 && s.to === 0;
      moves.push({ t: s.rest.t, do: 'lane', to: route === 'R' && into ? 1 : s.to, back: route === 'R' && out });
    }
    for (const j of course.jumps.filter(mine)) moves.push({ t: j.off.t, do: 'up' });
    moves.push({ t: course.dive.off.t, do: 'up' });
    for (const s of course.slides.filter(mine)) moves.push({ t: s.swipe.t, do: 'down' });
    moves.sort((a, b) => a.t - b.t);
  }
  const g = { lane: 0, jumpAt: -9, slideTo: -9, queued: false, stun: -9, island: false, side: null, fan: false, got: 0, of: 0, finds: 0, bumps: 0, caught: false };
  const SLIDE = 0.62, EARLY = 0.03;
  const height = (t) => { const u = (t - g.jumpAt) / jumpLen; return u > 0 && u < 1 ? 4 * u * (1 - u) : 0; };
  const sliding = (t) => t < g.slideTo || (g.queued && t >= g.jumpAt + jumpLen && t < g.jumpAt + jumpLen + SLIDE);
  let mi = 0;
  const act = (upTo) => {
    for (; mi < moves.length && moves[mi].t <= upTo; mi++) {
      const m = moves[mi], now = m.t, air = now < g.jumpAt + jumpLen;
      if (g.queued && now >= g.jumpAt + jumpLen) { g.slideTo = g.jumpAt + jumpLen + SLIDE; g.queued = false; }
      if (m.do === 'lane') g.lane = m.to;
      else if (m.do === 'up') { if (!air) { g.jumpAt = now; g.slideTo = -9; g.queued = false; } }
      else if (air) g.queued = true;
      else g.slideTo = now + SLIDE;
    }
  };
  const bump = (t) => { g.bumps++; g.stun = t + 0.3; };
  for (const e of ev) {
    const t = tAt(e.n);
    act(t - EARLY);
    const h = height(t);
    const on = (r) => !r || (g.side ? r === g.side : r === (g.lane < 0 ? 'L' : g.lane > 0 ? 'R' : ''));
    if (e.type === 'piece') {
      const q = e.q, raised = (q.kind === 'run' && q.up > 0.3) || q.up === 1;
      const got = t >= g.stun && ((q.kind === 'row' && g.fan) || q.lane === g.lane) && (raised ? h > 0.3 : h < 0.85);
      if (q.kind !== 'leaf' && q.kind !== 'find' && (got || on(q.route))) g.of++;
      if (!got) continue;
      if (q.kind === 'leaf') g.fan = true;
      else if (q.kind === 'find') g.finds++;
      else g.got++;
    } else if (e.type === 'log') { if (on(e.j.route) && h < 0.3) bump(t); }
    else if (e.type === 'trunk') { if (on(e.s.route) && !(sliding(t) && h < 0.3)) bump(t); }
    else if (e.type === 'rock') { if (e.r.lanes.includes(g.lane)) bump(t); }
    else if (e.type === 'isle') { if (g.lane === 0) { bump(t); g.lane = 1; } g.island = true; g.side = g.lane < 0 ? 'L' : 'R'; }
    else if (e.type === 'shore') g.island = false;
    else if (e.type === 'fold') g.fan = false;
    else if (e.type === 'catch') g.caught = h > 0.05;
  }
  return g;
}
for (const [name, len] of [["the page's jump, five sixteenths", 0.625], ["the game's jump, 0.56 s", 0.56]]) {
  for (const route of ['L', 'R']) {
    const g = robot(route, len), all = route === 'L' ? course.amber.left : course.amber.right, finds = route === 'L' ? 3 : 2;
    ok(g.got === all && g.of === all && g.finds === finds && g.bumps === 0 && g.caught, `the robot clean going ${route} with ${name}: ${g.got} of ${g.of} (${all}), ${g.finds} finds (${finds}), ${g.bumps} bumps, ${g.caught ? 'caught' : 'missed'}`);
  }
}
const idle = robot('L', 0.56, true);
ok(idle.bumps > 20 && !idle.caught && idle.got < 150, `a player who does nothing is bumped and misses the catch (${idle.got} pieces, ${idle.bumps} bumps)`);

if (fail.length) {
  console.error(`NOT WRITTEN. ${fail.length} check${fail.length > 1 ? 's' : ''} failed:\n` + fail.map((f) => '  ' + f).join('\n'));
  process.exit(1);
}

const one = (v) => JSON.stringify(v);
const list = (a) => `[\n${a.map((v) => '  ' + one(v)).join(',\n')}\n ]`;
fs.writeFileSync(path.join(HERE, 'song-course.json'), `{\n${Object.entries(course).map(([k, v]) => ` ${one(k)}: ${Array.isArray(v) && typeof v[0] === 'object' ? list(v) : one(v)}`).join(',\n')}\n}\n`);
console.log(course.sections.map((s) => `${s.name} ${course.bars[s.bar].m}-${s.bar + s.bars < course.bars.length ? course.bars[s.bar + s.bars].m : course.meters} m (${s.tune}, ${s.band})`).join(' | '));
console.log(`${course.seconds} s, ${course.meters} m; ${course.amber.left} pieces going left and ${course.amber.right} going right, ${course.finds.length} finds, ${course.jumps.length} jumps and the dive, ${course.slides.length} slides, ${course.rocks.length} boulders, ${course.swipes.length} swipes`);
console.log(`a player who does nothing: ${idle.got} of ${idle.of} pieces, ${idle.bumps} bumps`);
