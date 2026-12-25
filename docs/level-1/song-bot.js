// A robot player for the rebuilt level 1, for test runs on the dev server. It plays the level in
// the game itself, faster than real time, on a pretend clock: every move on its beat (or a little
// early or late), each way round the island.
//
//   1. Sound off first, so nothing plays aloud:  localStorage['rr-sound1'] = '0'
//   2. Open  http://localhost:5173/?nopause&ending
//   3. In the console:
//        const { play } = await import('/docs/level-1/song-bot.js');
//        await play({ side: 'L' });                 // clean, left of the island
//        await play({ side: 'R', off: 0.075 });     // right of it, every move 75 ms late
//        await play({ idle: true });                // no moves at all
//        await play({ side: 'L', miss: 6 });        // every sixth move not made
//        await play({ side: 'L', from: 582 });      // from where a missed catch picks up
//        await play({ side: 'L', through: true });  // on through the hatching to the results
//
// It answers with what happened: the amber, the finds, every bump, and when the dash and the
// catch fell in the music.
export async function play(options = {}) {
  const bot = await robot(options);
  let guard = 0;
  while (guard++ < 90 * (options.hz ?? 60) && !bot.done()) {
    bot.frame();
    if (guard % 240 === 0) await new Promise((done) => setTimeout(done, 0));
  }
  const out = bot.summary();
  if (!options.quiet) console.log(JSON.stringify(out));
  return out;
}

/** The robot, a frame at a time: `frame()` makes its moves and steps the game once, `done()` says when the run is over, `summary()` how it went. */
export async function robot({ side = 'L', off = 0, idle = false, miss = 0, from = null, dive = true, hz = 60, through = false } = {}) {
  const layout = await (await fetch(new URL('./song-course.json', import.meta.url))).json();
  const g = window.rrGame;
  const rr = window.rr;
  if (!g || !g.SONG) throw new Error('open the game with ?nopause first (and without ?old)');
  const st = g.st;
  const LEAD = 3; // the trail starts 3 m before the chase does
  rr.renderer.setAnimationLoop(null);
  // (one frame thrown away first, so that every frame of the run itself is the same length and two runs can be laid side by side)
  let T = (window.rrBotClock ?? 1e6) + 1;
  rr.view.update(T, rr.renderer);
  g.reset();
  st.started = true;
  if (from != null) g.tryAgain(from + LEAD);

  // where the song is, for a place on the trail
  const bars = layout.bars;
  const barOf = (m) => { let i = bars.length - 1; while (i > 0 && bars[i].m > m) i--; return i; };
  const secAt = (m) => { const b = bars[barOf(m)]; return b.t + (m - b.m) / (b.stride * 2); };
  const paceAt = (m) => bars[barOf(m)].stride * 2;

  // what it does, and where
  const mine = (x) => !x.route || x.route === side;
  const moves = [];
  if (!idle) {
    for (const s of layout.swipes) {
      const into = s.forced && s.to === -1 && s.n >= layout.island.pieces[0].n && s.n <= layout.island.to.n;
      const inside = !into && s.n > layout.island.pieces[0].n && s.n <= layout.island.pieces[1].n;
      if (side === 'R' && inside) continue;
      const out = s.forced && s.from === -1 && s.to === 0;
      const to = side === 'R' && into ? 1 : s.to;
      const was = side === 'R' && out ? 1 : s.from;
      moves.push({ m: s.rest.m, move: to > was ? 'right' : 'left' });
    }
    for (const j of layout.jumps.filter(mine)) moves.push({ m: j.off.m, move: 'up' });
    for (const d of layout.slides.filter(mine)) moves.push({ m: d.swipe.m, move: 'down' });
    moves.sort((a, b) => a.m - b.m);
    if (miss) for (let i = moves.length - 1; i >= 0; i--) if (i % miss === miss - 1) moves.splice(i, 1);
  }
  for (const mv of moves) mv.s = mv.m + LEAD + off * paceAt(mv.m);
  let next = moves.findIndex((mv) => mv.s >= st.s);
  if (next < 0) next = moves.length;

  const log = { side, off, idle, bumps: [], dash: null, caught: null, missed: false, lost: false, speeds: {}, far: 0 };
  const seen = new Set();
  let clock = 0; // seconds of the game's own time, by the frames stepped
  const END = g.END;
  const frame = () => {
    const before = st.end;
    while (next < moves.length && st.s >= moves[next].s) g.act(moves[next++].move);
    if (dive && st.end === END.dash) g.act('up');
    T += 1 / hz;
    window.rrBotClock = T;
    rr.view.update(T, rr.renderer);
    clock += 1 / hz;
    for (const row of g.bumped) {
      if (seen.has(row)) continue;
      seen.add(row);
      log.bumps.push(`${row.kind} at ${(row.s - LEAD).toFixed(1)} m`);
    }
    if (before !== END.dash && st.end === END.dash) log.dash = { m: +(st.s - LEAD).toFixed(2), clock: +clock.toFixed(3), song: +secAt(st.s - LEAD).toFixed(3), speed: +st.speed.toFixed(2) };
    if (before !== END.caught && st.end === END.caught) log.caught = { clock: +clock.toFixed(3), afterDash: +(clock - log.dash.clock).toFixed(3) };
    if (st.end === END.miss) log.missed = true;
    if (st.lostT > 0 && !log.lost) log.lost = `at ${(st.s - LEAD).toFixed(0)} m, after ${seen.size} bumps`;
    log.far = Math.max(log.far, st.gap);
    const bar = barOf(st.s - LEAD) + 1;
    if (st.end === END.chase && st.speed > 0) (log.speeds[bar] ??= []).push(st.speed);
  };
  // (`through`: on past the catch, through the hatching, to the results or the journal card)
  const done = () => Boolean(log.missed || log.lost || st.end >= (through ? END.card : END.caught));
  const summary = () => {
  // how it went, piece by piece
  const A = g.AMBER;
  const way = (a) => !a.side || a.side === (side === 'L' ? -1 : 1);
  const left = [];
  let got = 0, of = 0, knocked = 0;
  A.forEach((a, i) => {
    if (from != null && a.s < from + LEAD) return;
    if (g.collected[i]) got++;
    if (!way(a)) return;
    of++;
    if (g.knocked[i] > 0) knocked++;
    else if (!g.collected[i] && a.s < st.s) left.push(`${(a.s - LEAD).toFixed(1)} m lane ${a.lane}`);
  });
  const pace = {};
  for (const [bar, list] of Object.entries(log.speeds)) pace[bar] = [Math.min(...list).toFixed(2), Math.max(...list).toFixed(2)];
  const steady = Object.entries(pace).filter(([bar, [lo, hi]]) => Number(bar) > 2 && lo !== hi).map(([bar, r]) => `bar ${bar}: ${r.join(' to ')}`);
  const out = {
    side, off, idle,
    amber: st.amber, collected: got, of, knocked, missedPieces: left,
    finds: st.found.map(Boolean),
    bumps: log.bumps,
    egg: +(st.eggS - st.s).toFixed(2), eggFurthest: +log.far.toFixed(1),
    dash: log.dash, caught: log.caught, missedCatch: log.missed, lost: log.lost,
    unsteadyPace: steady,
    result: g.result(),
    seconds: +clock.toFixed(2),
  };
  return out;
  };
  return { frame, done, summary, layout, secAt };
}
