// Level 1, Jehol Forest, rebuilt on its song (2026-12-25): the course, as data, and the level 1
// the game runs (src/game/course.ts) since Drew played it and said swap. It stands beside
// course.mjs, the level 1 the game had before, which is still there behind the link ?old.
//
// Where every piece of amber, jump, slide and boulder goes is not decided here. That comes from the
// song page Drew and Aidan picked from (docs/music/level-1/song.html), written down by
// make-course.mjs as song-course.json and handed to build() below. What IS decided here is what
// the page has no say in: the ground (slopes and bends), which obstacle stands at each place, the
// hints, the golden leaf's reach, where a missed catch picks up again, and the cliff.
//
// Distances are meters along the trail from where the chase begins. Lanes are -1 (left), 0, 1.
// The song is 40 bars at 120 beats a minute. To bar 32 a beat is 4 m of ground (8 m/s, as the
// level has always been); from bar 33, the home stretch, a beat is 5 m (10 m/s) at the same tempo.
import { EGG, KIND_NAME, LANE, MOVE } from './course.mjs';

export { EGG, KIND_NAME, LANE, MOVE };
/** Meters a second where the beats are 4 m apart. The pace follows the beats: 10 m/s where they are 5 m apart. */
export const SPEED = 8;

// ---------------------------------------------------------------- the ground
// Bars count from 1. The song's Fern hollow is its first eight bars: the first two keep the shape
// the nest has always had, so the opening scene is untouched.
export const TRAIL = [
  { id: 'nest', name: 'Off the nest', bars: [1, 2], slope: -0.08, turn: 0 },
  { id: 'hollow', name: 'Fern hollow', bars: [3, 8], slope: -0.11, turn: [0.5, -0.6] },
  { id: 'drop1', name: 'First drop', bars: [9, 12], slope: -0.3, turn: 0.08, drop: true, checkpoint: true },
  { id: 'windfall', name: 'Windfall', bars: [13, 16], slope: -0.09, turn: 0.45 },
  { id: 'giants', name: 'Under the giants', bars: [17, 20], slope: -0.12, turn: -0.6 },
  { id: 'ginkgo', name: 'The old ginkgo', bars: [21, 28], slope: -0.08, turn: 0.3, checkpoint: true },
  { id: 'drop2', name: 'Second drop', bars: [29, 32], slope: -0.28, turn: -0.1, drop: true, checkpoint: true },
  { id: 'home', name: 'Home stretch', bars: [33, 39], slope: -0.06, turn: -0.45 },
  // Bar 40 is the egg's dash. It waits 9 m short of the edge and sets off when the runner is 3.2 m
  // behind it. Measured in the game, with the ground ending 12.6 m into the bar the dash starts
  // half a meter into it (0.05 s at this pace), and the catch, 1.95 s later, lands where bar 41
  // would begin.
  { id: 'edge', name: 'The edge', bars: [40, 40], slope: -0.02, turn: 0.2, edge: 12.6 },
];

// ---------------------------------------------------------------- which obstacle stands where
// The page says "something in this lane", "a jump here", "a slide here". These say what. Each is
// keyed by where the page put it, in meters, so a layout that has moved cannot be dressed by
// mistake: build() stops if a place here has nothing, or a place in the layout has no choice.
//
// A shut lane: a boulder or a tree. Listed in the layout's own order, the lane just left first.
// Where two lanes are shut it is one of each, so a pair never reads as a wall.
const SHUT = {
  50: ['boulder'], 66: ['tree', 'boulder'], 82: ['tree'], 98: ['boulder', 'tree'], // Fern hollow: one swipe a bar
  228: ['boulder'], // Windfall
  322: ['tree'], 330: ['boulder', 'tree'], 340: ['boulder'], 354: ['tree', 'boulder'], // the ginkgo, before the island
  517: ['boulder'], 554.5: ['tree', 'boulder'], 574.5: ['tree'], 614.5: ['boulder'], 637: ['boulder', 'tree'], // home stretch
};
// A jump: a fallen log, a creek, or the young Psittacosaurus crossing. L and R are the island's sides.
const JUMP = {
  206: 'log', 222: 'log', 238: 'creek', 246: 'log', 254: 'log', // Windfall: two logs to learn on, then the creek, then two in one bar
  294: 'log', 302: 'log', // under the giants: two in one bar, as Windfall ended (the first was a trunk to slide under until Drew's play of build 138)
  334: 'log', 358: 'creek', // the ginkgo
  '394L': 'log', '410L': 'log', '418L': 'creek', '442L': 'log', // the island's left: the hidden find hangs over the creek
  '394R': 'log', '418R': 'creek', '442R': 'log', // its right: the same creek comes out from under the rock
  510: 'log', // the foot of the second drop, landing on the home stretch
  529.5: 'crossing', 559.5: 'log', 599.5: 'creek', 619.5: 'log', 629.5: 'log', // home stretch
};
// A slide: a trunk propped across the trail, or the hollow log.
const SLIDE = {
  266: 'arch', 282: 'hollow', 314: 'arch', // under the giants: the hollow log is the second, where the line has just moved into its lane
  346: 'arch', 378: 'arch', // the ginkgo
  '402L': 'arch', '426L': 'arch', '434L': 'arch', // the island's left
  544.5: 'arch', 564.5: 'arch', 604.5: 'arch', 644.5: 'arch', // home stretch: nothing but trunks at this speed
};
/** A hollow log is 3.4 m long and is placed by its middle, this far past the beat its swipe falls on (its mouth comes about 1.6 m after the beat). */
const HOLLOW_PAST = 4;

/** The first-time hints the game shows on the way down. (The fork's is its two labels; Fan out's comes with the leaf; the last comes with the dash.) */
const HINTS = ['Swipe left or right', 'Swipe up to jump', 'Swipe down to slide'];
/** The fans stay out for this many meters past the leaf: long enough to sweep the last row, and folded before the line picks up again. */
const FAN_REACH = 40;
/**
 * NOT USED BY THE GAME since Drew played the level: a missed catch starts the level over ("No retry
 * at all", 2026-12-25). Kept in case that changes. It was: miss the catch and the run picks up
 * again here, bar 36, beat 3, in the middle lane. It is the one clear stretch of the home stretch
 * (the third hidden find is 5 m on, in that lane), about seven seconds before the dash. The top of
 * bar 37 would be the tidier place in the music, but a log stands 7.5 m into it, too soon for a
 * runner setting off from a standstill.
 */
const RETRY = { bar: 36, beat: 3 };

/** Height of a piece above the trail: on the line, low under a trunk, and up over a jump. */
const LIFT = { line: 0.34, low: 0.26, arc: 0.6 };

const key = (x) => `${x.m}${x.route ?? ''}`;

/** Everything placed in absolute meters from the start of the chase, from the layout make-course.mjs wrote. */
export function build(layout) {
  const barM = [...layout.bars.map((b) => b.m), layout.meters];
  const sections = TRAIL.map((sec) => {
    const start = barM[sec.bars[0] - 1];
    const end = barM[sec.bars[1]];
    return { ...sec, start, end, length: end - start };
  });
  const sectionAt = (m) => (sections.find((s) => m < s.end) ?? sections[sections.length - 1]).id;
  const branch = (route) => (route === 'L' ? 'left' : route === 'R' ? 'right' : null);
  const used = new Set();
  const pick = (table, x, what) => {
    const kind = table[key(x)];
    if (!kind) throw new Error(`song-course: no obstacle chosen for the ${what} at ${key(x)} m`);
    used.add(table === SHUT ? `s${key(x)}` : table === JUMP ? `j${key(x)}` : `d${key(x)}`);
    return kind;
  };

  const rows = [];
  for (const r of layout.rocks) {
    const kinds = pick(SHUT, r, 'shut lane');
    if (kinds.length !== r.lanes.length) throw new Error(`song-course: ${r.lanes.length} lanes are shut at ${r.m} m and ${kinds.length} obstacles are chosen`);
    const parts = r.lanes.map((lane, i) => ({ kind: kinds[i], lanes: [lane] }));
    rows.push({ s: r.m, kind: kinds[0], move: 'around', parts, branch: null, onlyFor: null, section: sectionAt(r.m) });
  }
  for (const j of layout.jumps) {
    const kind = pick(JUMP, j, 'jump');
    rows.push({ s: j.m, kind, move: 'jump', parts: [{ kind, lanes: [-1, 0, 1] }], branch: branch(j.route), onlyFor: null, section: sectionAt(j.m), swipe: j.off.m, lane: j.lane });
  }
  for (const d of layout.slides) {
    const kind = pick(SLIDE, d, 'slide');
    const hollow = kind === 'hollow';
    if (hollow && d.route) throw new Error('song-course: the hollow log has boulders beside it, which the island leaves no room for');
    rows.push({ s: hollow ? d.swipe.m + HOLLOW_PAST : d.m, kind, move: 'slide', parts: [{ kind, lanes: hollow ? [d.lane] : [-1, 0, 1] }], branch: branch(d.route), onlyFor: null, section: sectionAt(d.m), swipe: d.swipe.m, lane: d.lane });
  }
  for (const [table, tag] of [[SHUT, 's'], [JUMP, 'j'], [SLIDE, 'd']]) {
    for (const k of Object.keys(table)) if (!used.has(tag + k)) throw new Error(`song-course: an obstacle is chosen for ${k} m, where the layout has nothing`);
  }
  rows.sort((a, b) => a.s - b.s);

  // The amber. A piece knows what it plays: `midi`, the pitch as it sounds, and `long` for a note
  // that rings on to the next; or `third`, its place in a row the fans sweep (0 left, 1, 2 right).
  const under = (p) => layout.slides.some((d) => (!d.route || !p.route || d.route === p.route) && p.n >= d.swipe.n && p.n <= d.swipe.n + 5 && (d.route ? true : p.lane === d.lane));
  const amber = [];
  for (const p of layout.pieces) {
    if (p.kind === 'leaf' || p.kind === 'find') continue;
    const piece = { s: p.m, lane: p.lane, lift: p.kind === 'run' ? LIFT.line + LIFT.arc * p.up : under(p) ? LIFT.low : LIFT.line, kind: p.kind, route: p.route ?? null };
    if (p.snd.type === 'note') Object.assign(piece, { midi: p.snd.midi, long: p.snd.dur16 > 4 });
    else if (p.snd.type === 'row') piece.third = p.snd.third;
    else throw new Error(`song-course: a piece at ${p.m} m plays nothing the game knows (${p.snd.type})`);
    amber.push(piece);
  }
  amber.sort((a, b) => a.s - b.s || a.lane - b.lane);

  const finds = layout.finds.map((f, i) => ({ s: f.m, lane: f.lane, n: i + 1, ...(f.high ? { high: true } : {}), section: sectionAt(f.m) }));
  const hints = layout.hints.filter((h) => HINTS.includes(h.text)).map((h) => ({ s: h.m, text: h.text }));
  const labels = layout.hints.find((h) => h.sec === 'ginkgo');
  const last = sections[sections.length - 1];
  const retry = barM[RETRY.bar - 1] + (RETRY.beat - 1) * layout.bars[RETRY.bar - 1].stride;

  return {
    sections,
    rows,
    amber,
    finds,
    hints,
    checkpoints: sections.filter((s) => s.checkpoint).map((s) => s.start),
    power: { s: layout.fan.leaf.m, lane: 0, reach: FAN_REACH },
    island: [layout.island.from.m, layout.island.to.m],
    labelsFrom: labels ? labels.m : null,
    retryFrom: retry,
    end: last.start + last.edge,
    chaseEnd: last.start,
    total: layout.meters,
    /**
     * What the music needs, bar by bar: where the bar begins on the ground, how far apart its
     * beats are, and which parts of the band play it (the base and the kick always do).
     */
    song: {
      bars: layout.bars.map((b) => ({ m: b.m, stride: b.stride, level: b.level, parts: b.parts.filter((p) => p !== 'base' && p !== 'kick') })),
      end: layout.meters,
      pulse: layout.picks.pulse,
      amber: { left: layout.amber.left, right: layout.amber.right },
    },
  };
}

/** The rules this layout is held to, worked out from the data. */
export function check(level) {
  const out = [];
  const bars = level.song.bars;
  const barOf = (m) => { let i = 0; while (i + 1 < bars.length && bars[i + 1].m <= m + 1e-6) i++; return i; };
  const secs = (a, b) => { // seconds from a to b on the ground
    let t = 0;
    for (let i = barOf(a); i <= barOf(b); i++) {
      const from = Math.max(a, bars[i].m), to = Math.min(b, i + 1 < bars.length ? bars[i + 1].m : level.song.end);
      t += (to - from) / (bars[i].stride * 2);
    }
    return t;
  };
  const onBeat = (m) => { const b = bars[barOf(m)]; const x = (m - b.m) / b.stride; return Math.abs(x - Math.round(x)) < 1e-6; };
  const sixteenth = (m) => { const b = bars[barOf(m)]; const x = ((m - b.m) / b.stride) * 4; return Math.abs(x - Math.round(x)) < 1e-6; };

  const moved = level.rows.filter((r) => r.move !== 'around');
  const off = moved.filter((r) => !onBeat(r.swipe));
  out.push({ rule: 'Every jump and slide is swiped on a beat', value: off.length ? `${off.length} are not` : `all ${moved.length}`, ok: off.length === 0 });
  const stray = level.amber.filter((a) => !sixteenth(a.s));
  out.push({ rule: 'Every piece of amber lies on a sixteenth of the song', value: stray.length ? `${stray.length} do not` : `all ${level.amber.length}`, ok: stray.length === 0 });
  const mute = level.amber.filter((a) => a.midi === undefined && a.third === undefined);
  out.push({ rule: 'Every piece has a note to play', value: mute.length ? `${mute.length} have none` : 'yes', ok: mute.length === 0 });
  for (const [name, side] of [['left', 'right'], ['right', 'left']]) {
    const way = level.rows.filter((r) => r.branch !== side);
    let least = Infinity;
    for (let i = 1; i < way.length; i++) if (way[i].s - way[i - 1].s > 0.01) least = Math.min(least, secs(way[i - 1].s, way[i].s));
    out.push({ rule: `Obstacles at least 0.4 s apart, going ${name}`, value: `${least.toFixed(2)} s`, ok: least >= 0.4 });
  }
  const walled = level.rows.filter((r) => r.move === 'around' && new Set(r.parts.flatMap((p) => p.lanes)).size > 2);
  out.push({ rule: 'A shut lane always leaves a way past', value: `${walled.length} rows shut all three`, ok: walled.length === 0 });
  const onPiece = level.rows.filter((r) => r.move === 'around' && level.amber.some((a) => Math.abs(a.s - r.s) < 1.3 && r.parts.some((p) => p.lanes.includes(a.lane))));
  out.push({ rule: 'Nothing stands on a piece of amber', value: `${onPiece.length} do`, ok: onPiece.length === 0 });
  const hollow = level.rows.filter((r) => r.kind === 'hollow');
  for (const h of hollow) {
    const turn = level.amber.find((a) => a.s > h.s - 2 && a.s < h.s + 3 && a.lane !== h.lane && !a.route);
    out.push({ rule: 'The line stays in the hollow log\'s lane all the way through it', value: turn ? `it leaves at ${turn.s} m` : `yes, at ${h.s} m`, ok: !turn });
  }
  for (const [text, move] of [['Swipe left or right', 'around'], ['Swipe up to jump', 'jump'], ['Swipe down to slide', 'slide']]) {
    const h = level.hints.find((x) => x.text === text);
    const r = level.rows.find((x) => x.move === move);
    const ahead = h && r ? secs(h.s, r.s) : 0;
    // (the page Drew played shows the slide's hint as its section begins, a second and a quarter before the first trunk)
    out.push({ rule: `"${text}" hint before the first one`, value: `${ahead.toFixed(2)} s ahead`, ok: ahead >= 1.2 });
  }
  const [from, to] = level.island;
  const beside = level.rows.filter((r) => !r.branch && r.s > from - 8 && r.s < to + 2);
  out.push({ rule: 'Round the island, every obstacle is on one side or the other', value: `${beside.length} are not`, ok: beside.length === 0 });
  const fanned = level.rows.filter((r) => r.s > level.power.s - 4 && r.s < level.power.s + level.power.reach + 4);
  out.push({ rule: 'Nothing but amber while the fans are out', value: `${fanned.length} obstacles`, ok: fanned.length === 0 });
  const rowsS = level.amber.filter((a) => a.third !== undefined).map((a) => a.s);
  const lastRow = Math.max(...rowsS), next = Math.min(...level.amber.filter((a) => a.s > lastRow).map((a) => a.s));
  const fold = level.power.s + level.power.reach;
  out.push({ rule: 'The fans sweep the last row and fold before the line picks up', value: `fold at ${fold} m: last row ${lastRow} m, next piece ${next} m`, ok: fold > lastRow - 3.6 && fold + 3.6 < next });
  const dashAt = level.end - 9 - 3.2, lastBar = bars[bars.length - 1];
  out.push({ rule: "The egg's dash begins as the last bar does", value: `${dashAt.toFixed(1)} m; bar ${bars.length} begins at ${lastBar.m} m`, ok: dashAt >= lastBar.m && dashAt < lastBar.m + 1 });
  const near = level.rows.filter((r) => r.s > level.retryFrom - 1 && secs(level.retryFrom, r.s) < 1.4);
  out.push({ rule: 'A missed catch picks up with at least 1.4 s before anything', value: near.length ? `${near[0].kind} ${secs(level.retryFrom, near[0].s).toFixed(2)} s on` : `from ${level.retryFrom} m, ${secs(level.retryFrom, lastBar.m).toFixed(1)} s before the dash`, ok: near.length === 0 });
  for (let i = 1; i < level.hints.length; i++) {
    const d = secs(level.hints[i - 1].s, level.hints[i].s);
    if (d < 2.8) out.push({ rule: 'Hints never overlap', value: `${d.toFixed(1)} s apart`, ok: false });
  }
  return out;
}

/** The layout's numbers. */
export function stats(level) {
  const count = (side) => level.rows.filter((r) => r.branch !== side);
  const kinds = {};
  for (const r of level.rows) for (const p of r.parts) kinds[p.kind] = (kinds[p.kind] ?? 0) + (r.move === 'around' ? p.lanes.length : 1);
  return {
    meters: level.total,
    amberLeft: level.song.amber.left,
    amberRight: level.song.amber.right,
    rowsLeft: count('right').length,
    rowsRight: count('left').length,
    kinds,
    drop: level.sections.reduce((sum, s) => sum + s.length * -s.slope, 0),
  };
}
