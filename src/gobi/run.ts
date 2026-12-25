// Level 2, the Gobi, as a rough playable level: the song page's layout and rules
// (docs/music/level-2/song.html, "Play it") in the real engine, with stand-in art. It is here to
// answer what the page couldn't: how the speed and the canyon feel through the game's camera.
//
// It stands beside level 1 and shares its tools (the runner's rig, the paint, the shadows), not
// its run: level 1 ties its music to the ground, and here the ground follows the song. Nothing
// stops the song, so a bump costs the next few notes and not the chase.
//
// The two animals are the real ones (art/velociraptor.py, art/protoceratops.py). How the
// Protoceratops behaves is a proposal: see quarry.ts. The obstacles are the desert's own (art/gobi.py).

import * as THREE from 'three';
import { addReloadGuard } from '../app/build';
import type { Sound } from '../audio/sound';
import { listenForMoves, type Move } from '../game/input';
import type { RunResult } from '../game/run';
import { RaptorRig, raptorStride, type RaptorState } from '../hero/raptor';
import { blinkAt } from '../hero/rig';
import type { Lookdev } from '../lookdev/scene';
import { paintMaterial, world } from '../render/paint';
import { SunShadow } from '../render/shadow';
import { instances, loadKit, loadSkinned, type Placement } from '../world/assets';
import { makeContactShadow, makeGlow, makeGlowField, makeMistField } from '../world/fx';
import { rng, smoothstep } from '../world/noise';
import { makeSky } from '../world/sky';
import { barAt, COURSE, END_S, LANE, on, placeAt, sectionAt, sixteenthOf, speedOf, startOf, type Piece, type Rock } from './course';
import { makeGobiHud } from './hud';
import { CANYON_FROM, Desert } from './land';
import { Moods } from './moods';
import { BOLT, Quarry, STANDS, type Ending } from './quarry';
import { Scenery, Strips } from './scenery';
import type { Song } from './song';

import propsUrl from '../assets/models/props.glb?url';
import gobiUrl from '../assets/models/gobi.glb?url';
import cousinUrl from '../assets/models/caudipteryx.glb?url';
import heroUrl from '../assets/models/velociraptor.glb?url';
import quarryUrl from '../assets/models/protoceratops.glb?url';

// The rules, as on the song page Drew played clean and called right.
const SLIDE_S = 0.62;
// A piece of amber sounds as the runner's chest reaches it, as in level 1. So at the moment a note is
// heard the runner's hips, which is where `s` is, are this far short of the piece.
const REACH = 0.5;
/** The tune is asked for this long before the phone needs it, on top of the phone's own lag. */
const AHEAD = 0.05;
// How forgiving a piece is. It counts if the runner was in its lane just before it, or gets there just
// after: anything the runner is seen to touch. A piece caught late opens the tune late, that once.
const JUST_LEFT = 0.13;
const LATE = 0.13;
/** A piece not had this long after it was reached shuts the tune (and opens it again if it is caught after all). */
const SHUT = 0.04;
/** A slide may start this late at the first arch. */
const LATE_SLIDE = 0.06;
/** Seconds of notes a bump costs. */
const STUN = 0.3;
const JUMP_HEIGHT = 0.72;
/** Bars of run-up before a section that is started from the middle. */
const RUN_UP = 2;

export interface GobiView extends Lookdev {
  /** Start the level: from the top, or from a section. */
  play(section?: number): void;
  /** Take the stage: the light, the controls. `wait` shows a start button (for a page opened straight on this level). */
  enter(wait?: boolean): void;
  /** Put the level away and go back to the home screen. */
  home(): void;
  onHome: (() => void) | null;
  /** Set by the app when it has a results screen: called at the end of a whole run, in place of the test sheet. */
  onResults: ((run: RunResult) => void) | null;
}
export interface GobiHooks {
  sound: Sound;
  song: Song;
  home: boolean;
  quality?(): string;
}

type Event =
  | { t: number; type: 'piece'; i: number; p: Piece }
  | { t: number; type: 'log' }
  | { t: number; type: 'rock'; lanes: number[] }
  | { t: number; type: 'in' | 'out' };
/** What is known of an event so far: nothing, that it is the runner's, or that it isn't yet. */
const enum Say { Nothing, Yes, NotYet }

export async function buildGobi(ui: HTMLElement, stage: HTMLElement, hooks: GobiHooks): Promise<GobiView> {
  const { song, sound } = hooks;
  const [props, desert, heroModel, quarryModel, cousin] = await Promise.all([loadKit(propsUrl), loadKit(gobiUrl), loadSkinned(heroUrl), loadSkinned(quarryUrl), loadSkinned(cousinUrl)]);
  const query = new URLSearchParams(location.search);
  const testing = query.has('nopause');
  /** The test controls (start from a section, the switches, the copied result): a page opened straight on the level, or ?test. */
  const test = !hooks.home || query.has('test');
  const bot = query.has('bot');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 0.46, 0.3, 2500);
  const land = new Desert();
  const moods = new Moods();
  const rnd = rng(2207);

  // ---------------------------------------------------------------- sky and ground
  const begin = land.track.sample(0);
  const overall = land.track.sample(END_S).pos.clone().sub(begin.pos).setY(0).normalize();
  const bearing = Math.atan2(overall.x, -overall.z);
  // low, ahead and to the right: the sunset, and later the moon in the same place
  const az = bearing + THREE.MathUtils.degToRad(27);
  const el = THREE.MathUtils.degToRad(17);
  const sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
  scene.add(makeSky());
  const eye0 = land.place(0, 0, 1.45);
  const mesas = land.buildMesas(eye0, bearing);
  const mesaMat = mesas.material as THREE.ShaderMaterial;
  scene.add(mesas, land.buildGround(), land.buildWalls());

  // ---------------------------------------------------------------- what is in the way
  const level = (s: number, u: number, lift = 0, scale = 1, follow = 1): Placement => ({ position: land.place(s, u, lift), yaw: 0, scale, tilt: land.basis(s, follow) });
  const turned = (p: Placement, yaw: number): Placement => {
    p.tilt!.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    return p;
  };
  // Nothing comes twice running. A bag of kinds is drawn from in a shuffled order, and the last few
  // drawn are kept out of the next bag's first picks.
  const bag = (kinds: string[], gap: number) => {
    let left: string[] = [];
    const recent: string[] = [];
    return () => {
      if (!left.some((k) => !recent.includes(k))) left = [...kinds];
      const can = left.filter((k) => !recent.includes(k));
      const pick = can[Math.floor(rnd() * can.length)];
      left.splice(left.indexOf(pick), 1);
      recent.push(pick);
      if (recent.length > gap) recent.shift();
      return pick;
    };
  };
  const place = (list: Strips) => {
    const group = new THREE.Group();
    list.build(group, desert, true);
    scene.add(group);
    strips.push(list);
    return group;
  };
  const strips: Strips[] = [];
  /** Redder down in the canyon, a little lighter or darker each. */
  const stained = (s: number) => {
    const red = smoothstep(CANYON_FROM - 10, CANYON_FROM + 20, s);
    const k = 1.1 + rnd() * 0.24; // (the side we see is always the shaded one)
    return new THREE.Color(k, k * (1 - 0.16 * red), k * (1 - 0.24 * red));
  };

  // over: a dead tree, a bed of rock, a giant's back bones, a row of stones
  const across = new Strips(50, 230);
  const nextJump = bag(['jump_tree', 'jump_ledge', 'jump_bones', 'jump_stones'], 2);
  COURSE.jumps.forEach((j, i) => {
    const name = i === 0 ? 'jump_tree' : nextJump();
    const p = turned(level(on(j.m), (rnd() - 0.5) * 0.3), (rnd() < 0.5 ? Math.PI : 0) + (rnd() - 0.5) * 0.1);
    if (name === 'jump_ledge' || name === 'jump_stones') p.tint = stained(on(j.m));
    across.add(name, on(j.m), p);
  });
  // under: ribs in the open and once more by moonlight, bridges of rock in the canyon, a leaning tree.
  // A slide lasts six sixteenths: something at its mouth and again toward its end. The last stands a
  // little short of the end, so the camera is out from under it before the next move is due.
  const roofs = COURSE.slides.map((sl) => ({ from: on(sl.in.m), to: on(sl.out.m) - 1.6 }));
  const KINDS = ['slide_ribs', 'slide_tree', 'slide_arch', 'slide_tree', 'slide_arch', 'slide_ribs', 'slide_arch'];
  roofs.forEach((r, i) => {
    const name = KINDS[i % KINDS.length];
    const ribs = name === 'slide_ribs';
    // (the ribs go on from end to end: the runner goes right through the chest)
    const spots = ribs ? [r.from + 0.7, (r.from + 0.5 + r.to) / 2, r.to - 0.2] : [r.from + 0.5, r.to];
    spots.forEach((s, k) => {
      // (the second is never the first over again)
      const which = !ribs && k ? `${name}2` : name;
      const p = ribs ? level(s, 0, 0, 1 + 0.06 * Math.sin(k * 2)) : turned(level(s, 0), (k % 2 ? Math.PI : 0) + (rnd() - 0.5) * 0.08);
      if (name === 'slide_arch') p.tint = stained(s);
      across.add(which, s, p);
    });
  });
  place(across);

  // Round: seven kinds of standing rock. Two layouts of the middle: the song page's, and a harder
  // one with the same notes (docs/level-2/make-course.mjs).
  const placeRocks = (list: Rock[]) => {
    const out = new Strips(50, 230);
    const next = bag(['go_hoodoo', 'go_spire', 'go_slab', 'go_stack', 'go_split', 'go_pitted', 'go_stump'], 4);
    let wide = 0;
    for (const r of list) {
      const s = on(r.m);
      const [a, b] = [...r.lanes].sort((x, y) => x - y);
      if (b !== undefined && b - a === 1 && wide++ % 2 === 0) {
        // two lanes side by side: every other time one broad rock fills both
        out.add('go_ridge', s, { ...turned(level(s, ((a + b) / 2) * LANE, -0.04, 1, 0), (rnd() < 0.5 ? Math.PI : 0) + (rnd() - 0.5) * 0.24), tint: stained(s) });
        continue;
      }
      for (const lane of r.lanes) {
        // each a little bigger or smaller, turned its own way, and not quite in line with its neighbor
        const size = 0.92 + rnd() * 0.16;
        out.add(next(), s, { ...turned(level(s + (rnd() - 0.5) * 0.3, lane * LANE + (rnd() - 0.5) * 0.05, -0.04, size, 0), rnd() * 6.28), tint: stained(s) });
      }
    }
    return place(out);
  };
  const layouts = {
    easier: { lanes: COURSE.pieces.map((p) => p.lane), rocks: COURSE.rocks, models: placeRocks(COURSE.rocks) },
    harder: { lanes: COURSE.harder.lanes, rocks: COURSE.harder.rocks, models: placeRocks(COURSE.harder.rocks) },
  };
  const scenery = new Scenery(scene, desert, cousin, land, { s: STANDS, u: 0.95 });

  // ---------------------------------------------------------------- the amber
  const liftOf = (p: Piece) => (p.kind === 'run' ? 0.3 + JUMP_HEIGHT * (p.up ?? 0) : p.kind === 'land' ? 0.46 : p.kind === 'find' ? 0.42 : 0.3);
  const pieces = COURSE.pieces.map((p) => ({ ...p, pos: land.place(on(p.m), p.lane * LANE, liftOf(p)) }));
  const taken = new Uint8Array(pieces.length);
  const gem = props.get('amber')![0].geometry;
  const NEAR = 110; // how many pieces can be in sight at once, at most
  const strand = (heart: [number, number, number], edge: [number, number, number], glow: string, size: number) => {
    const mat = paintMaterial('amber');
    mat.uniforms.uGemHeart.value.set(...heart);
    mat.uniforms.uGemEdge.value.set(...edge);
    const mesh = new THREE.InstancedMesh(gem, mat, NEAR);
    const halo = makeGlowField(NEAR, glow, 0.42, 0.45);
    mesh.frustumCulled = halo.frustumCulled = false;
    halo.renderOrder = 3;
    scene.add(mesh, halo);
    return { mesh, halo, size, n: 0 };
  };
  const strands = {
    amber: strand([1, 0.8, 0.3], [0.85, 0.33, 0.03], '#ffb347', 0.19),
    // the tune goes to the canyon's synth for a phrase: violet, as on the song page
    synth: strand([0.86, 0.72, 1], [0.4, 0.2, 0.82], '#b08cff', 0.19),
    find: strand([0.72, 0.93, 1], [0.16, 0.5, 0.86], '#8fd8ff', 0.36),
  };
  const m4 = new THREE.Matrix4();
  const still = new THREE.Quaternion();
  const size3 = new THREE.Vector3();
  let firstNear = 0;
  function showAmber(s: number, stormy: number) {
    while (firstNear < pieces.length && on(pieces[firstNear].m) < s - 4) firstNear++;
    for (const k of Object.values(strands)) k.n = 0;
    for (let i = firstNear; i < pieces.length && on(pieces[i].m) < s + 135; i++) {
      if (taken[i] === 1) continue;
      const p = pieces[i];
      // knocked loose by a bump: it shrinks away, so it is plain that it can't be had
      const left = taken[i] === 3 ? 1 - (song.at - st.bumpAt) / 0.22 : 1;
      if (left <= 0) continue;
      const k = p.kind === 'find' ? strands.find : p.synth ? strands.synth : strands.amber;
      if (k.n >= NEAR) continue;
      k.mesh.setMatrixAt(k.n, m4.compose(p.pos, still, size3.setScalar(k.size * left)));
      // In the storm the glow is a little wider, and dies away with distance. Over a jump the pieces
      // stand so close that their glows add up, so there it is narrower instead.
      const far = on(p.m) - s;
      const glow = 1 + stormy * ((p.kind === 'run' ? -0.3 : 0.45) * (1 - smoothstep(16, 46, far)) - smoothstep(34, 60, far));
      k.halo.setMatrixAt(k.n, m4.compose(p.pos, still, size3.setScalar(k.size * 4.3 * left * glow)));
      k.n++;
    }
    for (const k of Object.values(strands)) {
      k.mesh.count = k.halo.count = k.n;
      k.mesh.visible = k.halo.visible = k.n > 0;
      // (the dust is already pale, and a glow is added to it: less goes a long way)
      (k.halo.material as THREE.ShaderMaterial).uniforms.uStrength.value = 0.42 - 0.14 * stormy;
      k.mesh.instanceMatrix.needsUpdate = k.halo.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- the runner, and the air round it
  const rig = new RaptorRig(heroModel);
  const quarry = new Quarry(quarryModel, land);
  quarry.addTo(scene);
  const hero = new THREE.Group();
  hero.add(rig.root);
  scene.add(hero);
  const heroShadow = makeContactShadow(0.95, 1.7, 0.46);
  scene.add(heroShadow);
  const spark = makeGlow('#ffcf6a', 1.5, 0); // swells as a piece is taken
  spark.renderOrder = 4;
  const puff = makeGlow('#e6c39a', 1, 0); // dust, where something is bumped
  puff.renderOrder = 4;
  scene.add(spark, puff);
  const strength = (mesh: THREE.Mesh) => (mesh.material as THREE.ShaderMaterial).uniforms.uStrength as { value: number };
  // sheets of blown dust, for the storm only
  const DUST = 12;
  const dust = makeMistField(DUST);
  for (let i = 0; i < DUST; i++) dust.set(i, 16 + (i % 3) * 9, 5 + (i % 3) * 2.5, i * 9.1, '#c69a6a', 0.72);
  dust.mesh.renderOrder = 2;
  scene.add(dust.mesh);

  const shadow = new SunShadow(27, 170);
  let shadowAt = -1e9;

  // ---------------------------------------------------------------- state
  const lineUp = (rocks: Rock[]): Event[] => [
    ...pieces.map((p, i) => ({ t: p.t, type: 'piece' as const, i, p })),
    ...COURSE.jumps.map((j) => ({ t: j.t, type: 'log' as const })),
    ...rocks.map((r) => ({ t: r.t, type: 'rock' as const, lanes: r.lanes })),
    ...COURSE.slides.flatMap((sl) => [{ t: sl.in.t, type: 'in' as const }, { t: sl.out.t, type: 'out' as const }]),
  ].sort((a, b) => a.t - b.t);
  let events = lineUp(COURSE.rocks);
  /** Lay the middle out, the harder way or as it was. */
  function layOut(harder: boolean) {
    const now = harder ? layouts.harder : layouts.easier;
    pieces.forEach((p, i) => {
      p.lane = now.lanes[i];
      land.place(on(p.m), p.lane * LANE, liftOf(p), p.pos);
    });
    layouts.harder.models.visible = harder;
    layouts.easier.models.visible = !harder;
    events = lineUp(now.rocks);
  }
  const said = new Uint8Array(events.length + 200); // (room for either layout)
  const fresh = () => ({
    started: false,
    paused: false,
    done: false,
    next: 0,
    /** The next one whose sound is still to be asked for: it runs ahead of `next` by the phone's lag. */
    ask: 0,
    /** Reached and not got, but still near enough to be: places in `events`. */
    open: [] as number[],
    /** Whether the last piece reached was got. While it was, the next is taken to be on its way. */
    form: true,
    /** The find whose wail has been asked for. */
    wailed: -1,
    /** The section it was started from, and the moment scoring begins. */
    from: 0,
    scoreFrom: 0,
    lane: 0,
    /** The lane before this one, and when it was left. */
    wasLane: 0,
    leftAt: -9,
    bumpAt: -9,
    jumpAt: -9,
    jumpLen: 0.55,
    slideTo: -9,
    /** Inside a run of arches: down until the far end. */
    under: false,
    /** A swipe down in the air, kept for the landing. */
    queued: false,
    stunTo: -9,
    amber: 0,
    found: [false, false, false],
    stats: COURSE.sections.map(() => ({ got: 0, of: 0, bumps: 0 })),
    hintTo: 0,
    /** The Protoceratops has bolted, and the player has been told. */
    chased: false,
    // how it is drawn
    s: placeAt(0) - REACH,
    u: 0,
    speed: 0,
    phase: 0,
    air: 0,
    slide: 0,
    heading: 0,
    flinch: 0,
    fan: 0,
    shake: 0,
    puff: 0,
    spark: 0,
    camU: 0,
    duck: 0,
    clock: 0,
    /** Creeping, 0 to 1. */
    prowl: 1,
    /** The last leap, 0 to 1, and how it came out. */
    pounce: 0,
    ending: 'running' as Ending,
    endT: 0,
  });
  let st = fresh();
  let active = false;
  const heroState: RaptorState = { phase: 0, speed: 0, run: 1, air: 0, airTilt: 0, slide: 0, lean: 0 };

  // what is set on the pause sheet, kept between visits
  const KEPT = 'rr-gobi-test';
  const keep = { harder: true, quarry: true };
  try {
    const was = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as { harder?: boolean; nudge?: number; quarry?: boolean };
    // (the switches are test controls: the game itself is always the harder middle with the Protoceratops in it)
    keep.harder = test ? (was.harder ?? true) : true;
    keep.quarry = test ? (was.quarry ?? true) : true;
    song.nudge = Number(was.nudge) || 0;
  } catch {
    /* nothing kept */
  }
  const remember = () => {
    try {
      localStorage.setItem(KEPT, JSON.stringify({ harder: keep.harder, quarry: keep.quarry, nudge: song.nudge }));
    } catch {
      /* private browsing */
    }
  };

  const hud = makeGobiHud(ui, {
    test,
    sections: COURSE.sections,
    soundOn: () => sound.on,
    onSound: (yes) => {
      sound.setOn(yes);
      song.setOn(yes);
    },
    onPause: () => pause(true),
    onResume: () => pause(false),
    onStart: (section) => play(section),
    harder: () => keep.harder,
    onHarder: (yes) => {
      keep.harder = yes; // (from the next start on)
      remember();
    },
    quarry: () => keep.quarry,
    onQuarry: (yes) => {
      keep.quarry = yes;
      remember();
    },
    timing: () => song.timing,
    onNudge: (ms) => {
      song.nudge = THREE.MathUtils.clamp(song.nudge + ms / 1000, -0.2, 0.3);
      remember();
    },
    onHome: hooks.home ? () => leave() : undefined,
    quality: hooks.quality,
  });

  function pause(yes: boolean) {
    if (!active || !st.started || st.done || st.paused === yes) return;
    st.paused = yes;
    hud.setPaused(yes);
    if (yes) song.pause();
    else {
      st.wailed = -1;
      askAgain(st.next); // (what had been asked for went with the sound)
      song.resume();
    }
  }

  function play(section = 0) {
    const bar = COURSE.sections[section].bar;
    const startBar = Math.max(0, bar - (bar ? RUN_UP : 0));
    const t0 = COURSE.barT[startBar];
    layOut(keep.harder);
    st = fresh();
    st.started = true;
    st.from = section;
    st.scoreFrom = COURSE.barT[bar] - 0.01;
    st.next = st.ask = events.findIndex((e) => e.t >= t0 - 0.001);
    said.fill(Say.Nothing);
    st.s = placeAt(t0) - REACH;
    st.speed = speedOf(startBar);
    quarry.reset();
    taken.fill(0);
    firstNear = 0;
    shadowAt = -1e9;
    hud.waiting(false);
    hud.finish(null);
    hud.setPaused(false);
    hud.setAmber(0);
    hud.setFinds(st.found);
    hud.hint(null);
    if (section === 0 && keep.quarry) {
      // what the slow start is for
      hud.hint('Shh! Sneak up on it');
      st.hintTo = 5;
    }
    song.play(startBar ? t0 : -0.4); // (a breath before the first drum, so it isn't clipped)
  }

  function leave() {
    song.stop();
    st = fresh();
    active = false;
    hud.setPaused(false);
    hud.finish(null);
    view.onHome?.();
  }

  // ---------------------------------------------------------------- the rules
  const heightAt = (t: number) => {
    const k = (t - st.jumpAt) / st.jumpLen;
    return k > 0 && k < 1 ? 4 * k * (1 - k) : 0;
  };
  const landing = () => st.jumpAt + st.jumpLen;
  const slidingAt = (t: number) => st.under || t < st.slideTo || (st.queued && t >= landing() && t < landing() + SLIDE_S);

  function act(move: Move) {
    if (!active || !st.started || st.paused || st.done) return;
    const t = song.at;
    const inAir = t < landing();
    if (move === 'left' || move === 'right') {
      const to = THREE.MathUtils.clamp(st.lane + (move === 'left' ? -1 : 1), -1, 1);
      if (to === st.lane) return;
      sound.step_();
      st.wasLane = st.lane;
      st.leftAt = t;
      st.lane = to;
    } else if (move === 'up') {
      if (inAir || st.under) return;
      st.jumpAt = t;
      st.jumpLen = 5 * sixteenthOf(barAt(t)); // from the take-off beat, down just past the next
      st.slideTo = -9;
      st.queued = false;
    } else if (inAir) st.queued = true;
    else st.slideTo = t + SLIDE_S;
  }

  const FINDS = COURSE.pieces.flatMap((p, i) => (p.kind === 'find' ? [i] : []));
  const voice = (p: Piece) => (p.synth ? 'synth' : 'lead');

  /** Is a piece the runner's, going by how things stand at `t`? Over a jump, by how high it will be. */
  function has(p: Piece, t: number, justLeft = JUST_LEFT): boolean {
    if (t < st.stunTo) return false;
    const lane = p.lane === st.lane || (p.lane === st.wasLane && song.at - st.leftAt < justLeft);
    const h = heightAt(t);
    return lane && (p.kind === 'run' && (p.up ?? 0) > 0.3 ? h > 0.3 : h < 0.85);
  }

  /** Forget what was said of the events from place `n` on, and ask again. */
  function askAgain(n: number) {
    song.forget();
    for (let i = n; i < st.ask; i++) said[i] = Say.Nothing;
    st.ask = Math.min(st.ask, n);
  }

  /**
   * Ask for the tune a little ahead. Over Bluetooth that is a fifth of a second and more, before the
   * swipe or the jump for a piece has been made. So a player who has been getting them is trusted to
   * get this one too, and the tune is only shut once a piece is really missed: that miss is heard
   * late by the phone's lag, where the other way round every swipe cost a note that had been earned.
   */
  function ask(t: number) {
    for (; st.ask < events.length && events[st.ask].t <= t; st.ask++) {
      const e = events[st.ask];
      if (e.type === 'piece') {
        const sure = has(e.p, e.t, 0);
        const yes = sure || (st.form && e.t >= st.stunTo);
        said[st.ask] = yes ? Say.Yes : Say.NotYet;
        song.tune(voice(e.p), yes, e.t);
        // A wail is only let off on trust where the lag is long (Bluetooth), and would otherwise be late.
        if ((sure || (yes && song.lag > 0.1)) && e.p.kind === 'find' && st.wailed !== e.i) {
          song.wail(FINDS.indexOf(e.i), e.t);
          st.wailed = e.i;
        }
      } else if (e.type === 'in') {
        const yes = (slidingAt(e.t) && heightAt(e.t) < 0.3) || (st.form && e.t >= st.stunTo);
        said[st.ask] = yes ? Say.Yes : Say.NotYet;
        song.tune('lead', yes, e.t); // (the guitar's dive over a slide)
      }
    }
  }

  function bump(t: number, stats: { bumps: number } | null) {
    if (stats) stats.bumps++;
    st.stunTo = t + STUN;
    st.bumpAt = song.at;
    // the next few notes are lost: shut the tune, and let the pieces go
    song.hush();
    for (let n = st.next; n < events.length && events[n].t < st.stunTo; n++) {
      const e = events[n];
      if (e.type === 'piece') taken[e.i] = 3;
    }
    st.form = false;
    st.wailed = -1; // (hushed with the rest)
    askAgain(st.next);
    st.flinch = 1;
    st.shake = 0.3;
    st.puff = 0.34;
    puff.position.copy(land.place(st.s + 0.4, st.lane * LANE, 0.35));
    sound.bump();
    hud.flash();
  }

  const statsOf = (e: Event) => (e.t >= st.scoreFrom ? st.stats[COURSE.sections.indexOf(sectionAt(barAt(e.t)))] : null);

  function take(e: Event & { type: 'piece' }) {
    taken[e.i] = 1;
    st.spark = 1;
    if (e.p.kind === 'find' && st.wailed !== e.i) song.wail(FINDS.indexOf(e.i), song.at);
    if (!st.form) {
      // back on it: what was asked for while it was off is asked for again
      st.form = true;
      askAgain(st.next);
    }
    if (e.p.kind === 'find') {
      st.found[FINDS.indexOf(e.i)] = true;
      hud.setFinds(st.found);
      hud.hint('A hidden find!');
      st.hintTo = e.t + 1.4;
      return;
    }
    const stats = statsOf(e);
    if (!stats) return;
    stats.got++;
    hud.setAmber(++st.amber);
  }

  /** Judge everything the runner has reached by `t`, which is what is being heard. */
  function judge(t: number) {
    // what was reached a moment ago and not got: still time?
    st.open = st.open.filter((n) => {
      const e = events[n];
      if (e.type === 'piece') {
        if (t > e.t + LATE || e.t < st.stunTo) {
          if (taken[e.i] === 0) taken[e.i] = 2;
          return false;
        }
        if (!has(e.p, t)) {
          if (t > e.t + SHUT && said[n] === Say.Yes) {
            // really missed, as far as can be told
            said[n] = Say.NotYet;
            st.form = false;
            askAgain(st.next);
            song.tune(voice(e.p), false, t);
            if (st.wailed === e.i) {
              song.unwail();
              st.wailed = -1;
            }
          }
          return true;
        }
        take(e);
        if (said[n] !== Say.Yes) song.tune(voice(e.p), true, t);
        return false;
      }
      if (slidingAt(t) && heightAt(t) < 0.3) {
        st.under = true;
        song.tune('lead', true, t);
        return false;
      }
      if (t <= e.t + LATE_SLIDE) return true;
      bump(t, statsOf(e));
      return false;
    });
    while (st.next < events.length && events[st.next].t <= t) {
      const n = st.next++;
      const e = events[n];
      if (e.type === 'piece') {
        const stats = statsOf(e);
        if (stats && e.p.kind !== 'find') stats.of++;
        // (asked for a moment ago; since then the runner may have moved off, or run into something)
        if (has(e.p, e.t)) {
          take(e);
          if (said[n] !== Say.Yes) song.tune(voice(e.p), true, t);
        } else st.open.push(n);
      } else if (e.type === 'log') {
        if (heightAt(e.t) < 0.3) bump(e.t, statsOf(e));
      } else if (e.type === 'rock') {
        if (e.lanes.includes(st.lane)) bump(e.t, statsOf(e));
      } else if (e.type === 'in') {
        if (slidingAt(e.t) && heightAt(e.t) < 0.3) st.under = true;
        else st.open.push(n);
      } else if (st.under) {
        st.under = false;
        st.slideTo = Math.max(st.slideTo, e.t + 0.08);
      }
    }
  }

  function finish() {
    st.done = true;
    const sum = (f: (s: (typeof st.stats)[number]) => number) => st.stats.reduce((a, s) => a + f(s), 0);
    const got = sum((s) => s.got);
    const of = sum((s) => s.of);
    const share = of ? got / of : 0;
    if (view.onResults && !test && st.from === 0) {
      // a whole run in the game itself: the results screen, scored as level 1 is
      const obstacles = events.filter((e) => e.type === 'log' || e.type === 'rock' || e.type === 'in').length;
      view.onResults({
        number: 2,
        level: 'Gobi Desert',
        note: st.ending === 'caught' ? 'The pounce lands!' : 'It got away! Catch more amber next time.',
        amber: got,
        finds: [...st.found],
        obstacles,
        cleared: Math.max(0, obstacles - sum((s) => s.bumps)),
      });
      return;
    }
    hud.finish({
      title: share >= 0.9 ? 'The pounce lands!' : share >= 0.6 ? 'Close on its tail' : 'It got away',
      lines: COURSE.sections.map((s, i) => ({ name: s.name, ...st.stats[i] })).filter((l) => l.of > 0),
      got,
      of,
      finds: st.found.filter(Boolean).length,
      bumps: sum((s) => s.bumps),
      from: st.from,
      harder: layouts.harder.models.visible,
    });
  }

  /** For tests (?bot): plays the path as it is laid out, a little ahead of time. */
  function robot(t: number) {
    const piece = pieces.find((p, i) => i >= firstNear && p.t > t + 0.01);
    if (piece && piece.lane !== st.lane && t > (pieces[pieces.indexOf(piece) - 1]?.t ?? 0) + 0.05) act(piece.lane > st.lane ? 'right' : 'left');
    const jump = COURSE.jumps.find((j) => j.off > t - 0.04 && j.off - t < 0.02);
    if (jump && t > landing()) act('up');
    const slide = COURSE.slides.find((sl) => sl.in.t > t && sl.in.t - t < 0.13);
    if (slide && !slidingAt(t) && !st.queued) act('down');
  }

  // ---------------------------------------------------------------- a frame
  function step(dt: number) {
    st.clock += dt;
    if (bot) robot(song.at);
    song.tick(dt);
    const t = song.at;
    if (st.queued && t >= landing()) {
      st.slideTo = landing() + SLIDE_S;
      st.queued = false;
    }
    judge(t);
    ask(t + song.lag + AHEAD);
    if (st.hintTo && t > st.hintTo) {
      hud.hint(null);
      st.hintTo = 0;
    }
    const bar = barAt(t);
    const before = st.s;
    st.s = placeAt(t) - REACH;
    const real = dt > 0 ? (st.s - before) / dt : 0;
    st.speed += (THREE.MathUtils.clamp(real, 0, 16) - st.speed) * Math.min(1, dt * 9);
    st.phase += (st.s - before) / raptorStride(Math.max(st.speed, 1));
    const ease = (tau: number) => 1 - Math.exp(-dt / tau);
    st.u += (st.lane * LANE - st.u) * ease(0.055);
    const toGo = (st.lane * LANE - st.u) / LANE;
    const headingTo = THREE.MathUtils.clamp(toGo * 0.8, -0.55, 0.55);
    st.heading += (headingTo - st.heading) * ease(Math.abs(headingTo) > Math.abs(st.heading) ? 0.035 : 0.22);
    const h = heightAt(t);
    // the pounce: the last jump of the song, feet first. It lands on the last beat, or it doesn't
    const pounced = t >= COURSE.seconds;
    const last_ = COURSE.jumps[COURSE.jumps.length - 1].off;
    if (pounced && st.ending === 'running') {
      const got = st.stats.reduce((a, x) => a + x.got, 0);
      const of = st.stats.reduce((a, x) => a + x.of, 0);
      st.ending = keep.quarry && got >= 0.9 * of && landing() > last_ ? 'caught' : 'away';
      if (st.ending === 'caught') {
        st.puff = 0.34;
        st.shake = 0.3;
        puff.position.copy(land.place(st.s + 0.5, st.u, 0.3));
      }
    }
    if (pounced) st.endT += dt;
    const leaping = t > last_ && h > 0.02;
    st.pounce += ((leaping ? 1 : st.ending === 'caught' ? 0.22 : 0) - st.pounce) * ease(leaping ? 0.09 : 0.16);
    st.prowl += ((t < COURSE.barT[COURSE.sections[1].bar] - 0.1 ? 1 : 0) - st.prowl) * ease(0.14);
    st.air += ((h > 0.03 ? 1 : 0) - st.air) * ease(0.05);
    st.slide += (((slidingAt(t) && h <= 0) || (pounced && st.ending === 'away') ? 1 : 0) - st.slide) * ease(0.05);
    st.fan += ((pounced || t > COURSE.jumps[COURSE.jumps.length - 1].off ? 1 : 0) - st.fan) * ease(0.1);
    st.flinch *= Math.exp(-dt / 0.14);
    st.shake = Math.max(0, st.shake - dt);
    st.puff = Math.max(0, st.puff - dt);
    st.spark *= Math.exp(-dt / 0.09);
    if (pounced && st.next >= events.length && st.shake === 0 && st.speed > 6) st.shake = 0.3;
    if (test) hud.where(pounced ? 'The pounce' : `${sectionAt(bar).name} · ${speedOf(bar).toFixed(1)}`);
    // (a pounce that lands is looked at a little longer)
    if (t > COURSE.seconds + (st.ending === 'caught' ? 3.4 : 2.4) && !st.done) finish();
    if (keep.quarry && !st.chased && t > BOLT - 0.1 && st.from === 0) {
      st.chased = true;
      hud.hint('It saw you. Chase it!');
      st.hintTo = t + 2.2;
    }
  }

  const up = new THREE.Vector3(0, 1, 0);
  const turn = new THREE.Quaternion();
  const look = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  function draw(dt: number, renderer: THREE.WebGLRenderer) {
    // the last leap is a bigger one, and ends on the Protoceratops's back
    const onTop = st.ending === 'caught' ? smoothstep(0, 0.12, st.endT) * 0.37 : 0;
    const y = heightAt(song.at) * (JUMP_HEIGHT + 0.55 * st.pounce) + onTop;
    const { s, u } = st;
    quarry.shown = keep.quarry;
    quarry.update(dt, song.at, st.clock, pieces, layouts.harder.models.visible ? COURSE.harder.rocks : COURSE.rocks, st.ending, st);
    hero.position.copy(land.place(s, u, y + 0.005));
    hero.quaternion.copy(land.basis(s, 0.8)).multiply(turn.setFromAxisAngle(up, -st.heading));
    const k = (song.at - st.jumpAt) / st.jumpLen;
    Object.assign(heroState, {
      phase: st.phase,
      speed: st.speed,
      run: Math.min(1, st.speed / 3),
      air: st.air,
      airTilt: k > 0 && k < 1 ? 1 - 2 * k : 0,
      slide: st.slide,
      flinch: st.flinch,
      fan: st.fan,
      lean: THREE.MathUtils.clamp((st.lane * LANE - u) / LANE, -1, 1),
      lookYaw: -st.heading * 0.75,
      idle: st.clock,
      // (on its back, it crouches with its wings spread over it, as a hawk does)
      prowl: Math.max(st.prowl * (1 - st.air), st.ending === 'caught' ? smoothstep(0.05, 0.4, st.endT) * 0.75 : 0),
      pounce: st.pounce,
      tailLow: st.duck,
      blink: Math.max(st.flinch, st.speed < 2 ? blinkAt(st.clock) : 0),
    });
    rig.pose(heroState);
    heroShadow.position.copy(land.place(s + 0.08, u, 0.02));
    heroShadow.quaternion.copy(land.basis(s));
    heroShadow.scale.setScalar(1 + y * 0.5);
    strength(heroShadow).value = 0.46 * (1 - Math.min(0.6, y * 0.6));
    spark.position.copy(land.place(s + 0.3, u, y + 0.42));
    spark.visible = st.spark > 0.02;
    strength(spark).value = 0.42 * st.spark;
    puff.visible = st.puff > 0;
    if (puff.visible) {
      const age = 1 - st.puff / 0.34;
      puff.scale.setScalar(0.6 + age * 1.5);
      strength(puff).value = 0.55 * (1 - age) ** 1.5;
    }

    // the camera is level 1's: behind and above, easing across with the runner, looking well down the trail
    st.camU += (u * 0.7 - st.camU) * (1 - Math.exp(-dt / 0.13));
    const camS = s - 2.6;
    let duck = 0;
    for (const r of roofs) {
      const out = Math.max(0, r.from - camS, camS - (r.to + 0.2));
      duck = Math.max(duck, 1 - smoothstep(1, 3.6, out));
    }
    st.duck += (duck - st.duck) * (1 - Math.exp(-dt / 0.047));
    // (after the pounce it comes down and round to the side, to see the two of them)
    const round = st.ending === 'caught' ? smoothstep(0.1, 1.7, st.endT) : 0;
    land.place(camS + 0.5 * round, st.camU + 1.75 * round, 1.45 + (y - onTop) * 0.42 - 1.05 * st.duck - 0.45 * round, camera.position);
    if (st.shake > 0) {
      const j = (st.shake / 0.3) * 0.045;
      camera.position.x += Math.sin(st.clock * 47) * j;
      camera.position.y += Math.cos(st.clock * 53) * j;
    }
    const onto = st.ending === 'caught' ? smoothstep(0, 0.75, st.endT) : 0;
    land.place(s + 13 - 12.6 * onto, u * (0.3 + 0.7 * onto), 0.5 - 0.2 * st.duck, look);
    camera.lookAt(look);
    camera.updateMatrixWorld();

    moods.set(s, camera.position.y);
    for (const strip of strips) strip.show(s);
    scenery.update(st.clock, s, camera, sunDir, s > startOf('last') - 30);
    mesas.position.set(camera.position.x - eye0.x, camera.position.y - eye0.y, camera.position.z - eye0.z);
    land.show(s - 8, s + 340);
    const stormy = smoothstep(on(COURSE.barM[20]) - 14, on(COURSE.barM[20]) + 10, s) * (1 - smoothstep(CANYON_FROM - 22, CANYON_FROM, s));
    showAmber(s, stormy);
    // the dust blows across from the left
    dust.mesh.visible = stormy > 0.02;
    if (dust.mesh.visible) {
      for (let i = 0; i < DUST; i++) {
        const ahead = 7 + ((i * 5.3) % 36);
        const across = (((st.clock * (7 + (i % 4) * 2) + i * 17) % 44) - 22) * 1.1;
        dust.move(i, land.place(s + ahead, across, 1.2 - 5 * (1 - stormy) + (i % 3) * 0.8, tmp));
      }
    }
    if (Math.abs(s - shadowAt) >= 2.5) {
      shadowAt = s;
      shadow.render(renderer, scene, land.place(s + 14, 0, 0, tmp));
    }
  }

  listenForMoves(stage, act);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'p') pause(!st.paused);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !testing) pause(true);
  });
  addReloadGuard(() => !active || !st.started || st.paused || st.done);

  let last = -1;
  let warm = true;
  const view: GobiView = {
    scene,
    camera,
    onHome: null,
    onResults: null,
    home: leave,
    play,
    enter(wait = false) {
      active = true;
      world.uSunDir.value.copy(sunDir);
      (mesaMat.uniforms.uTint.value as THREE.Color).set(1, 1, 1); // (the forest tints its ridges green)
      shadowAt = -1e9;
      last = -1;
      hud.waiting(wait);
      hud.setFinds(st.found);
      song.setOn(sound.on);
    },
    resize(aspect: number) {
      camera.aspect = aspect;
      const phone = 440 / 956;
      camera.fov = aspect <= phone ? 62 : THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(31)) * Math.min(1, (phone / aspect) * 1.25)));
      camera.updateProjectionMatrix();
    },
    steady: () => st.started && !st.paused && !st.done,
    update(time: number, renderer: THREE.WebGLRenderer) {
      // (a long frame is made up in full here, not cut short: the song does not wait)
      const dt = last < 0 ? 0 : Math.min(0.25, Math.max(0, time - last));
      last = time;
      if (warm) {
        warm = false;
        renderer.compile(scene, camera);
      }
      if (!st.paused) {
        world.uTime.value += dt;
        if (st.started) step(dt);
      }
      draw(st.paused ? 0 : dt, renderer);
    },
  };
  Object.assign(window, { rrGobi: { get st() { return st; }, song, view, act, play, pause, get events() { return events; }, pieces, land, moods, camera, taken, quarry } });
  return view;
}
