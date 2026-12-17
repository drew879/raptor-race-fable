// Level 2, the Gobi, as a rough playable level: the song page's layout and rules
// (docs/music/level-2/song.html, "Play it") in the real engine, with stand-in art. It is here to
// answer what the page couldn't: how the speed and the canyon feel through the game's camera.
//
// It stands beside level 1 and shares its tools (the runner's rig, the paint, the shadows), not
// its run: level 1 ties its music to the ground, and here the ground follows the song. Nothing
// stops the song, so a bump costs the next few notes and not the chase.
//
// Stand-ins, all to be replaced: the Caudipteryx for the Velociraptor, level 1's log, arch and
// boulder for the desert's own obstacles, block walls for the canyon. There is no Protoceratops yet.

import * as THREE from 'three';
import { addReloadGuard } from '../app/build';
import type { Sound } from '../audio/sound';
import { listenForMoves, type Move } from '../game/input';
import { blinkAt, HeroRig, strideLength, type HeroState } from '../hero/rig';
import type { Lookdev } from '../lookdev/scene';
import { paintMaterial, world } from '../render/paint';
import { SunShadow } from '../render/shadow';
import { instances, loadKit, loadSkinned, type Placement } from '../world/assets';
import { makeContactShadow, makeGlow, makeGlowField, makeMistField } from '../world/fx';
import { rng, smoothstep } from '../world/noise';
import { makeSky } from '../world/sky';
import { barAt, COURSE, END_S, LANE, on, placeAt, sectionAt, sixteenthOf, speedOf, type Piece } from './course';
import { makeGobiHud } from './hud';
import { CANYON_FROM, Desert } from './land';
import { Moods } from './moods';
import type { Song } from './song';

import propsUrl from '../assets/models/props.glb?url';
import heroUrl from '../assets/models/caudipteryx.glb?url';

// The rules, as on the song page Drew played clean and called right.
const SLIDE_S = 0.62;
/** Everything is judged this long before it arrives, so its note can start on the grid. */
const EARLY = 0.03;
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
  onHome: (() => void) | null;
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

export async function buildGobi(ui: HTMLElement, stage: HTMLElement, hooks: GobiHooks): Promise<GobiView> {
  const { song, sound } = hooks;
  const [props, heroModel] = await Promise.all([loadKit(propsUrl), loadSkinned(heroUrl)]);
  const query = new URLSearchParams(location.search);
  const testing = query.has('nopause');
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
  // The forest's models are mossy and dark, and the sun here is behind everything that is in the
  // way. So the stand-ins are painted over: bleached wood and pale red rock, light enough to stand
  // out from the ground at dusk and by night.
  const repaint = (from: string, as: string, color: string) => {
    const base = new THREE.Color(color);
    const parts = props.get(from)!.map((part) => {
      const geometry = part.geometry.clone();
      const paint = geometry.getAttribute('aPaint');
      const size = paint.itemSize;
      const out = new Float32Array(paint.count * 4);
      for (let i = 0; i < paint.count; i++) {
        const light = 0.3 * paint.getX(i) + 0.6 * paint.getY(i) + 0.1 * paint.getZ(i);
        const k = 0.8 + Math.min(0.5, light * 2.2); // (keeping some of the model's own light and dark)
        out.set([base.r * k, base.g * k, base.b * k, size > 3 ? 0.4 + 0.6 * paint.getW(i) : 1], i * 4);
      }
      geometry.setAttribute('aPaint', new THREE.BufferAttribute(out, 4));
      return { ...part, geometry };
    });
    props.set(as, parts);
  };
  repaint('log', 'gobi_log', '#c79a6c');
  repaint('arch', 'gobi_arch', '#d08256');
  repaint('boulder', 'gobi_rock', '#e58a5c');
  repaint('boulder', 'gobi_stone', '#c08a5e');
  scene.add(instances(props, 'gobi_log', COURSE.jumps.map((j) => level(on(j.m), 0)), true));
  // A slide lasts six sixteenths: an arch at its mouth and another toward its end. The second stands
  // a little short of the end, so the camera is out from under it before the next move is due.
  const arches: Placement[] = [];
  const roofs = COURSE.slides.map((sl) => ({ from: on(sl.in.m), to: on(sl.out.m) - 1.6 }));
  for (const r of roofs) for (const s of [r.from + 0.5, r.to]) arches.push(level(s, 0));
  scene.add(instances(props, 'gobi_arch', arches, true));
  const rocks: Placement[] = [];
  for (const r of COURSE.rocks) for (const lane of r.lanes) rocks.push(turned(level(on(r.m), lane * LANE, -0.05, 1.02, 0), rnd() * 6.28));
  scene.add(instances(props, 'gobi_rock', rocks, true));
  // loose stones off the trail: they say how fast the ground is going by, and mean nothing else.
  // They keep well clear of the lanes and stay low, so none is ever taken for a rock in the way.
  const stones: Placement[] = [];
  for (let s = -4; s < END_S + 60; s += 1.5) {
    const walled = s > CANYON_FROM - 10;
    if (rnd() < (walled ? 0.45 : 0.1)) continue;
    const side = rnd() < 0.5 ? -1 : 1;
    const u = walled ? 1.75 + rnd() * 0.7 : 1.9 + 11 * rnd() ** 2;
    const size = walled ? 0.22 + rnd() * 0.22 : (0.2 + rnd() * 0.4) * (1 + u * 0.07);
    stones.push({ ...turned(level(s, side * u, -0.06 * size, size, 0), rnd() * 6.28), tint: walled ? new THREE.Color(0.9, 0.62, 0.52) : undefined });
  }
  const loose = instances(props, 'gobi_stone', stones, true);
  const squat = new THREE.Matrix4().makeScale(1.7, 0.5, 1.5);
  const each = new THREE.Matrix4();
  for (const part of loose.children as THREE.InstancedMesh[]) {
    for (let i = 0; i < part.count; i++) {
      part.getMatrixAt(i, each);
      part.setMatrixAt(i, each.multiply(squat));
    }
  }
  scene.add(loose);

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
    const halo = makeGlowField(NEAR, glow, 0.42);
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
  function showAmber(s: number) {
    while (firstNear < pieces.length && on(pieces[firstNear].m) < s - 4) firstNear++;
    for (const k of Object.values(strands)) k.n = 0;
    for (let i = firstNear; i < pieces.length && on(pieces[i].m) < s + 135; i++) {
      if (taken[i] === 1) continue;
      const p = pieces[i];
      const k = p.kind === 'find' ? strands.find : p.synth ? strands.synth : strands.amber;
      if (k.n >= NEAR) continue;
      k.mesh.setMatrixAt(k.n, m4.compose(p.pos, still, size3.setScalar(k.size)));
      k.halo.setMatrixAt(k.n, m4.compose(p.pos, still, size3.setScalar(k.size * 4.3)));
      k.n++;
    }
    for (const k of Object.values(strands)) {
      k.mesh.count = k.halo.count = k.n;
      k.mesh.visible = k.halo.visible = k.n > 0;
      k.mesh.instanceMatrix.needsUpdate = k.halo.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- the runner, and the air round it
  const rig = new HeroRig(heroModel);
  const hero = new THREE.Group();
  hero.add(rig.root);
  scene.add(hero);
  const heroShadow = makeContactShadow(0.95, 1.35, 0.46);
  scene.add(heroShadow);
  const spark = makeGlow('#ffcf6a', 1.5, 0); // swells as a piece is taken
  spark.renderOrder = 4;
  const puff = makeGlow('#e6c39a', 1, 0); // dust, where something is bumped
  puff.renderOrder = 4;
  scene.add(spark, puff);
  const strength = (mesh: THREE.Mesh) => (mesh.material as THREE.ShaderMaterial).uniforms.uStrength as { value: number };
  // sheets of blown dust, for the storm only
  const DUST = 9;
  const dust = makeMistField(DUST);
  for (let i = 0; i < DUST; i++) dust.set(i, 16 + (i % 3) * 9, 5 + (i % 3) * 2.5, i * 9.1, '#d9b183', 0.6);
  dust.mesh.renderOrder = 2;
  scene.add(dust.mesh);

  const shadow = new SunShadow(27, 170);
  let shadowAt = -1e9;

  // ---------------------------------------------------------------- state
  const events: Event[] = [
    ...pieces.map((p, i) => ({ t: p.t, type: 'piece' as const, i, p })),
    ...COURSE.jumps.map((j) => ({ t: j.t, type: 'log' as const })),
    ...COURSE.rocks.map((r) => ({ t: r.t, type: 'rock' as const, lanes: r.lanes })),
    ...COURSE.slides.flatMap((sl) => [{ t: sl.in.t, type: 'in' as const }, { t: sl.out.t, type: 'out' as const }]),
  ].sort((a, b) => a.t - b.t);
  const fresh = () => ({
    started: false,
    paused: false,
    done: false,
    next: 0,
    /** The section it was started from, and the moment scoring begins. */
    from: 0,
    scoreFrom: 0,
    lane: 0,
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
    // how it is drawn
    s: placeAt(0),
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
  });
  let st = fresh();
  let active = false;
  const heroState: HeroState = { phase: 0, speed: 0, run: 1, air: 0, airTilt: 0, slide: 0, lean: 0 };

  const hud = makeGobiHud(ui, {
    sections: COURSE.sections,
    soundOn: () => sound.on,
    onSound: (yes) => {
      sound.setOn(yes);
      song.setOn(yes);
    },
    onPause: () => pause(true),
    onResume: () => pause(false),
    onStart: (section) => play(section),
    onHome: hooks.home ? () => leave() : undefined,
    quality: hooks.quality,
  });

  function pause(yes: boolean) {
    if (!active || !st.started || st.done || st.paused === yes) return;
    st.paused = yes;
    hud.setPaused(yes);
    if (yes) song.pause();
    else song.resume();
  }

  function play(section = 0) {
    const bar = COURSE.sections[section].bar;
    const startBar = Math.max(0, bar - (bar ? RUN_UP : 0));
    const t0 = COURSE.barT[startBar];
    st = fresh();
    st.started = true;
    st.from = section;
    st.scoreFrom = COURSE.barT[bar] - 0.01;
    st.next = events.findIndex((e) => e.t >= t0 - 0.001);
    st.s = placeAt(t0);
    st.speed = speedOf(startBar);
    taken.fill(0);
    firstNear = 0;
    shadowAt = -1e9;
    hud.waiting(false);
    hud.finish(null);
    hud.setPaused(false);
    hud.setAmber(0);
    hud.setFinds(st.found);
    hud.hint(null);
    song.play(t0);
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
      if (to !== st.lane) sound.step_();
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

  function bump(t: number, stats: { bumps: number } | null) {
    if (stats) stats.bumps++;
    st.stunTo = t + STUN;
    st.flinch = 1;
    st.shake = 0.3;
    st.puff = 0.34;
    puff.position.copy(land.place(st.s + 0.4, st.lane * LANE, 0.35));
    sound.bump();
    hud.flash();
  }

  /** Judge everything the runner reaches by `t`. */
  function judge(t: number) {
    while (st.next < events.length && events[st.next].t <= t) {
      const e = events[st.next++];
      const index = COURSE.sections.indexOf(sectionAt(barAt(e.t)));
      const stats = e.t >= st.scoreFrom ? st.stats[index] : null;
      const h = heightAt(e.t);
      if (e.type === 'piece') {
        const p = e.p;
        const raised = p.kind === 'run' && (p.up ?? 0) > 0.3;
        const got = e.t >= st.stunTo && p.lane === st.lane && (raised ? h > 0.3 : h < 0.85);
        taken[e.i] = got ? 1 : 2;
        // the tune is let through, or not
        song.tune(p.synth ? 'synth' : 'lead', got, e.t);
        if (p.kind === 'find') {
          if (got) {
            st.found[COURSE.pieces.filter((x) => x.kind === 'find').indexOf(COURSE.pieces[e.i])] = true;
            hud.setFinds(st.found);
            hud.hint('A hidden find!');
            st.hintTo = e.t + 1.4;
          }
        } else if (stats) {
          stats.of++;
          if (got) {
            stats.got++;
            hud.setAmber(++st.amber);
          }
        }
        if (got) st.spark = 1;
      } else if (e.type === 'log') {
        if (h < 0.3) bump(e.t, stats);
      } else if (e.type === 'rock') {
        if (e.lanes.includes(st.lane)) bump(e.t, stats);
      } else if (e.type === 'in') {
        const down = slidingAt(e.t) && h < 0.3;
        if (down) st.under = true;
        else bump(e.t, stats);
        song.tune('lead', down, e.t); // (the guitar's dive over a slide)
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
    hud.finish({
      title: share >= 0.9 ? 'The pounce lands!' : share >= 0.6 ? 'Close on its tail' : 'It got away',
      lines: COURSE.sections.map((s, i) => ({ name: s.name, ...st.stats[i] })).filter((l) => l.of > 0),
      got,
      of,
      finds: st.found.filter(Boolean).length,
      bumps: sum((s) => s.bumps),
      from: st.from,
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
    judge(t + EARLY);
    if (st.hintTo && t > st.hintTo) {
      hud.hint(null);
      st.hintTo = 0;
    }
    const bar = barAt(t);
    const before = st.s;
    st.s = placeAt(t);
    const real = dt > 0 ? (st.s - before) / dt : 0;
    st.speed += (THREE.MathUtils.clamp(real, 0, 16) - st.speed) * Math.min(1, dt * 9);
    st.phase += (st.s - before) / strideLength(Math.max(st.speed, 1));
    const ease = (tau: number) => 1 - Math.exp(-dt / tau);
    st.u += (st.lane * LANE - st.u) * ease(0.055);
    const toGo = (st.lane * LANE - st.u) / LANE;
    const headingTo = THREE.MathUtils.clamp(toGo * 0.8, -0.55, 0.55);
    st.heading += (headingTo - st.heading) * ease(Math.abs(headingTo) > Math.abs(st.heading) ? 0.035 : 0.22);
    const h = heightAt(t);
    // the pounce: down low with everything spread, and held
    const pounced = t >= COURSE.seconds;
    st.air += ((h > 0.03 ? 1 : 0) - st.air) * ease(0.05);
    st.slide += (((slidingAt(t) && h <= 0) || pounced ? 1 : 0) - st.slide) * ease(0.05);
    st.fan += ((pounced || t > COURSE.jumps[COURSE.jumps.length - 1].off ? 1 : 0) - st.fan) * ease(0.1);
    st.flinch *= Math.exp(-dt / 0.14);
    st.shake = Math.max(0, st.shake - dt);
    st.puff = Math.max(0, st.puff - dt);
    st.spark *= Math.exp(-dt / 0.09);
    if (pounced && st.next >= events.length && st.shake === 0 && st.speed > 6) st.shake = 0.3;
    hud.where(pounced ? 'The pounce' : `${sectionAt(bar).name} · ${speedOf(bar).toFixed(1)}`);
    if (t > COURSE.seconds + 2.4 && !st.done) finish();
  }

  const up = new THREE.Vector3(0, 1, 0);
  const turn = new THREE.Quaternion();
  const look = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  function draw(dt: number, renderer: THREE.WebGLRenderer) {
    const y = heightAt(song.at) * JUMP_HEIGHT;
    const { s, u } = st;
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
    land.place(camS, st.camU, 1.45 + y * 0.22 - 1.05 * st.duck, camera.position);
    if (st.shake > 0) {
      const j = (st.shake / 0.3) * 0.045;
      camera.position.x += Math.sin(st.clock * 47) * j;
      camera.position.y += Math.cos(st.clock * 53) * j;
    }
    land.place(s + 13, u * 0.3, 0.5 - 0.2 * st.duck, look);
    camera.lookAt(look);
    camera.updateMatrixWorld();

    moods.set(s, camera.position.y);
    mesas.position.set(camera.position.x - eye0.x, camera.position.y - eye0.y, camera.position.z - eye0.z);
    land.show(s - 8, s + 340);
    showAmber(s);
    // the storm's dust blows across from the left
    const stormy = smoothstep(on(COURSE.barM[20]) - 14, on(COURSE.barM[20]) + 10, s) * (1 - smoothstep(CANYON_FROM - 6, CANYON_FROM + 16, s));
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
  Object.assign(window, { rrGobi: { get st() { return st; }, song, view, act, play, pause, events, land, moods, camera, taken } });
  return view;
}
