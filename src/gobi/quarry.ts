// The Protoceratops in the run: where it is at every moment of the song, and what it is doing.
// How it behaves is a proposal (docs/level-2/stalk-and-animals.md), with a switch on the pause sheet.
//
//   stalk    it stands grazing where the sprint begins, and looks up in each pause of the tune
//   sprint   it sees the runner in the last bar and bolts on the downbeat
//   after    it runs ahead, as level 1's egg does, its lead set by the song and not by how well the
//            player is doing, so it is always there on the last beat
//   pounce   it goes down in a burst of sand, or it gets away
//
// It keeps out of the lane the amber is in, so it never hides the way.

import * as THREE from 'three';
import { ProtoRig, protoStride, type ProtoState } from '../hero/proto';
import type { SkinnedModel } from '../world/assets';
import { makeContactShadow, makeGlow } from '../world/fx';
import { smoothstep } from '../world/noise';
import { COURSE, LANE, on, placeAt, type Piece, type Rock } from './course';
import type { Desert } from './land';

export const BOLT = COURSE.barT[COURSE.sections.find((s) => s.id === 'sprint')!.bar];
/** Where it stands grazing, along the trail. */
export const STANDS = placeAt(BOLT) + 10.5;
const END = COURSE.seconds;
/** How hard it sets off, in meters a second each second, and for how long. */
const PUSH = 9.6;
const PUSH_S = 1.1;
/** Its lead over the runner after that: seconds into the song, meters. */
const LEAD: [number, number][] = [
  [BOLT + PUSH_S, STANDS + 0.5 * PUSH * PUSH_S ** 2 - placeAt(BOLT + PUSH_S)],
  [19, 8.5], [27, 7.8], [33, 9.5], [38, 10.5], [46, 10], [50, 8], [56, 7.2], [62, 8.6], [69, 7.2], [75, 8.2], [79.5, 7.6], [86, 6.6], [91, 5.4], [94.6, 4.1], [END - 1, 2.6], [END, 1.1],
];

function leadAt(t: number): number {
  let i = 0;
  while (i < LEAD.length - 2 && LEAD[i + 1][0] <= t) i++;
  const [t0, a] = LEAD[i];
  const [t1, b] = LEAD[i + 1];
  const k = THREE.MathUtils.clamp((t - t0) / (t1 - t0), 0, 1);
  const slope = (j: number) => {
    const p = LEAD[Math.max(0, j - 1)];
    const n = LEAD[Math.min(LEAD.length - 1, j + 1)];
    return (n[1] - p[1]) / (n[0] - p[0]);
  };
  const d = t1 - t0;
  const k2 = k * k;
  const k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * a + (k3 - 2 * k2 + k) * d * slope(i) + (-2 * k3 + 3 * k2) * b + (k3 - k2) * d * slope(i + 1);
}

/** The pauses of the stalk: from just after a line of amber to just before the next. */
const PAUSES: [number, number][] = [];
{
  const line = COURSE.pieces.filter((p) => p.t < BOLT);
  line.forEach((p, i) => {
    const next = line[i + 1]?.t ?? BOLT;
    if (next - p.t > 1) PAUSES.push([p.t + 0.35, i === line.length - 1 ? BOLT : next - 0.5]);
  });
}

export type Ending = 'running' | 'caught' | 'away';

export class Quarry {
  readonly group = new THREE.Group();
  shown = true;
  /** Where it is on the trail. */
  s = STANDS;
  u = 0;
  private rig: ProtoRig;
  private state: ProtoState = { phase: 0, speed: 0, run: 0 };
  private blob = makeContactShadow(1.15, 2.1, 0.5);
  private puffs = Array.from({ length: 7 }, () => ({ mesh: makeGlow('#e0b98a', 1, 0), age: 9, at: new THREE.Vector3() }));
  private nextPuff = 0;
  private heading = 0;
  private lane = 0;
  private caughtAt = 0;
  private v = 0;

  constructor(
    model: SkinnedModel,
    private land: Desert,
  ) {
    this.rig = new ProtoRig(model);
    this.group.add(this.rig.root);
    for (const p of this.puffs) p.mesh.renderOrder = 2;
  }

  addTo(scene: THREE.Scene) {
    scene.add(this.group, this.blob, ...this.puffs.map((p) => p.mesh));
  }

  reset() {
    this.s = STANDS;
    this.u = this.heading = this.lane = this.v = 0;
    this.caughtAt = 0;
    this.state = { phase: 0, speed: 0, run: 0 };
    for (const p of this.puffs) p.age = 9;
  }

  /** The lane to be in: not the amber's, not one with a rock in it, and not a change for nothing. */
  private pick(pieces: readonly Piece[], rocks: readonly Rock[]): number {
    const cost = [0, 0, 0];
    for (const p of pieces) {
      const d = on(p.m) - this.s;
      if (d > -2.5 && d < 5) cost[p.lane + 1] += 1;
    }
    for (const r of rocks) {
      const d = on(r.m) - this.s;
      if (d > -1 && d < 7) for (const l of r.lanes) cost[l + 1] += 20;
    }
    for (let l = 0; l < 3; l++) cost[l] += 0.6 * Math.abs(l - 1 - this.lane);
    return cost.indexOf(Math.min(...cost)) - 1;
  }

  /** `ending`: how the last beat turned out. `runner`: where the runner is, across and along. */
  update(dt: number, t: number, clock: number, pieces: readonly Piece[], rocks: readonly Rock[], ending: Ending, runner: { s: number; u: number }) {
    const st = this.state;
    const before = this.s;
    const ease = (tau: number) => 1 - Math.exp(-dt / tau);
    st.idle = clock;
    st.blink = 0;
    const seen = t > BOLT - 1.15;
    let alert = 0;
    let graze = 0;
    if (t < BOLT) {
      this.s = STANDS;
      const looking = PAUSES.some(([a, b]) => t > a && t < b);
      alert = looking || seen ? 1 : 0;
      graze = looking || seen ? 0 : 1;
    } else if (t < BOLT + PUSH_S) this.s = STANDS + 0.5 * PUSH * (t - BOLT) ** 2;
    else if (ending === 'caught') {
      // down, and sliding to a stop under the runner
      if (!this.caughtAt) this.caughtAt = t;
      this.s = runner.s + 0.42;
    } else if (ending === 'away') this.s += 13 * dt;
    else this.s = placeAt(t) + leadAt(t);
    const caught = ending === 'caught';

    // across the trail
    const closing = smoothstep(END - 1.5, END - 0.3, t);
    if (t > BOLT && ending === 'running') this.lane = this.pick(pieces, rocks);
    let to = t < BOLT ? 0.95 : this.lane * LANE;
    if (ending !== 'away') to += (runner.u - to) * closing;
    const uBefore = this.u;
    this.u += (to - this.u) * ease(t < BOLT ? 0.01 : caught ? 0.05 : 0.24);
    const across = dt > 0 ? (this.u - uBefore) / dt : 0;
    const real = dt > 0 ? (this.s - before) / dt : 0;
    this.v += (THREE.MathUtils.clamp(real, 0, 16) - this.v) * ease(0.08);

    // standing side on to the trail, it turns to run as it bolts
    const stood = t < BOLT ? 1 - 0.25 * smoothstep(BOLT - 0.5, BOLT, t) : 1 - smoothstep(BOLT, BOLT + 0.55, t);
    const head = THREE.MathUtils.clamp(across / Math.max(3, this.v), -0.6, 0.6);
    this.heading += (head - this.heading) * ease(0.1);

    // over the logs, and low under the arches
    let hop = 0;
    let duck = 0;
    if (!caught) {
      for (const j of COURSE.jumps) {
        const d = (this.s - on(j.m)) / 1.9;
        if (d > -1 && d < 1 && t > BOLT && j.t < END - 2) hop = Math.max(hop, 1 - d * d);
      }
      for (const sl of COURSE.slides) if (this.s > on(sl.in.m) - 1.6 && this.s < on(sl.out.m) + 0.4 && t > BOLT) duck = 1;
    }
    const y = hop * 0.46;

    st.speed = this.v;
    st.phase += (this.s - before) / protoStride(Math.max(this.v, 1));
    const ran = THREE.MathUtils.clamp(this.v / 5.5, 0, 1);
    st.run += ((caught ? 0 : ran) - st.run) * ease(caught ? 0.08 : 0.12);
    st.graze = (st.graze ?? 0) + (graze - (st.graze ?? 0)) * ease(0.28);
    st.alert = (st.alert ?? 0) + (alert - (st.alert ?? 0)) * ease(0.1);
    st.air = (st.air ?? 0) + ((hop > 0.12 ? 1 : 0) - (st.air ?? 0)) * ease(0.06);
    st.down = (st.down ?? 0) + ((caught ? 0.92 : duck * 0.42) - (st.down ?? 0)) * ease(caught ? 0.13 : 0.08);
    st.rear = 0;
    st.lean = THREE.MathUtils.clamp(across / 4, -1, 1);
    // it listens first one way and then the other; having seen the runner, it looks straight at it
    const search = Math.sin(clock * 1.7) * 0.55;
    // and now and then it looks back over its shoulder as it runs
    const back = t > BOLT + 2 && !caught ? Math.max(0, Math.sin(t * 0.9 - 1.2)) ** 6 * (Math.sin(t * 0.45) > 0 ? 0.85 : -0.85) : 0;
    const look = t < BOLT ? (seen ? -1.15 : alert * search) : back;
    st.lookYaw = (st.lookYaw ?? 0) + (look - (st.lookYaw ?? 0)) * ease(0.16);
    st.beak = caught ? 0.5 + 0.5 * Math.sin(clock * 9) : seen && t < BOLT ? 0.5 : 0;
    this.rig.pose(st);

    this.land.place(this.s, this.u, y + 0.004, this.group.position);
    this.group.quaternion
      .copy(this.land.basis(this.s, 0.9))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -this.heading + stood * 1.05 + (caught ? 0.38 * (st.down ?? 0) : 0)))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), caught ? 0.17 * (st.down ?? 0) : 0));
    this.land.place(this.s, this.u, 0.02, this.blob.position);
    this.blob.quaternion.copy(this.land.basis(this.s)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -this.heading + stood * 1.05));
    this.blob.scale.setScalar(1 + y * 0.4);

    // sand kicked up behind it
    this.nextPuff -= this.s - before;
    if (this.v > 4 && y < 0.05 && this.nextPuff <= 0 && dt > 0) {
      this.nextPuff = 1.15;
      const p = this.puffs.reduce((a, b) => (a.age > b.age ? a : b));
      p.age = 0;
      this.land.place(this.s - 0.5, this.u + (Math.random() - 0.5) * 0.4, 0.16, p.at);
    }
    for (const p of this.puffs) {
      p.age += dt;
      const k = p.age / 0.55;
      p.mesh.visible = this.shown && k < 1;
      if (!p.mesh.visible) continue;
      p.mesh.position.copy(p.at);
      p.mesh.position.y += k * 0.22;
      p.mesh.scale.setScalar(0.45 + k * 1.0);
      ((p.mesh.material as THREE.ShaderMaterial).uniforms.uStrength as { value: number }).value = 0.26 * (1 - k) ** 1.4;
    }
    this.group.visible = this.blob.visible = this.shown;
  }
}
