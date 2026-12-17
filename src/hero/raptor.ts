// The Velociraptor's body language, on top of the runner's rig (rig.ts): the same run, jump and
// slide, with what is its own added. A long tail, stiff for most of its length, that swings from
// its root and only follows at the tip. A second toe that keeps its claw off the ground. A low,
// creeping prowl for the stalk. And the pounce: feet first, claws down, wings thrown wide.

import * as THREE from 'three';
import type { SkinnedModel } from '../world/assets';
import { HeroRig, mixLeg, strideLength, type Build, type HeroState, type Leg } from './rig';

const DEG = Math.PI / 180;

/** As art/velociraptor.py builds it. */
export const VELOCIRAPTOR: Build = { femur: 0.2, tibia: 0.24, meta: 0.115, toe: 0.088, rest: [30, -38, 16, 88], hip: 0.49, contact: 0.62, belly: 0.17 };
export const raptorStride = (speed: number) => strideLength(speed, VELOCIRAPTOR.hip);

export interface RaptorState extends HeroState {
  /** 0..1, creeping: low on bent legs, neck and tail in one flat line, wings folded. */
  prowl?: number;
  /** 0..1, the leap at the end: feet and claws out in front, wings up and wide, mouth open. */
  pounce?: number;
  /** 0..1, tail held down, for when the camera is low behind it. */
  tailLow?: number;
}

const REACH: Leg = [98, 38, 62, 70]; // both feet thrown forward
const REACH_BACK: Leg = [86, 22, 48, 58];
/** Added to every pose while creeping: the legs fold, so the hips come down. */
const FOLD: Leg = [26, -22, 20, 0];

export class RaptorRig extends HeroRig {
  private lag = 0;
  private lagPitch = 0;
  private clock = 0;

  constructor(model: SkinnedModel) {
    super(model, 1, VELOCIRAPTOR);
  }

  protected override legs(s: HeroState) {
    const { prowl = 0, pounce = 0 } = s as RaptorState;
    if (prowl > 0) for (const leg of [this.legL, this.legR]) for (let k = 0; k < 3; k++) leg[k] += FOLD[k] * prowl * (1 - s.air) * (1 - s.slide);
    if (pounce > 0) {
      mixLeg(this.legL, REACH, pounce, this.legL);
      mixLeg(this.legR, REACH_BACK, pounce, this.legR);
    }
  }

  override pose(s: RaptorState) {
    super.pose(s);
    const { prowl = 0, pounce = 0, tailLow = 0 } = s;
    const TAU = Math.PI * 2;
    const fan = s.fan ?? 0;
    const flinch = s.flinch ?? 0;
    const sit = s.sit ?? 0;
    const run = s.run * (1 - s.slide) * (1 - sit);
    const still = 1 - s.run;
    const swing = Math.sin(s.phase * TAU);
    const bounce = Math.cos(s.phase * TAU * 2);
    const t = s.idle ?? 0;
    const dt = Math.min(0.1, Math.max(0, t - this.clock));
    this.clock = t;

    // ---- the tail. The root bends; the rest is a stiff rod that arrives a moment late
    const want = s.lean * 20 + (s.lookYaw ?? 0) * -8 + Math.sin(t * 0.8) * 7 * still + Math.sin(t * 2.6) * 5 * prowl;
    this.lag += (want - this.lag) * (1 - Math.exp(-dt / 0.16));
    const wantPitch = s.airTilt * 10 * s.air - s.slide * 6;
    this.lagPitch += (wantPitch - this.lagPitch) * (1 - Math.exp(-dt / 0.1));
    const hipsPitch = run * -7 + s.airTilt * 11 * s.air + s.slide * -3 + sit * 4 + flinch * 10 + pounce * 26 - prowl * 2;
    // (up is negative for a tail, which points backward). In a leap it hangs, out of the way of what is coming
    const up = run * 1 + bounce * 2.6 * run + s.air * -30 * (1 - pounce) - tailLow * 24 + s.slide * -5 + sit * 5 + flinch * 16 + fan * 6 + prowl * 3 + pounce * -10;
    const root = -up * DEG - hipsPitch * 0.92 * DEG;
    this.turn('tail1', root + this.lagPitch * 0.4 * DEG, (swing * -3.6 * run + this.lag * 0.62) * DEG, 0);
    this.turn('tail2', (-bounce * 1.6 * run + this.lagPitch * 0.3) * DEG, (swing * -2 * run + this.lag * 0.34) * DEG, 0);
    this.turn('tail3', (-bounce * 1.4 * run + this.lagPitch * 0.2) * DEG, (Math.sin((s.phase - 0.08) * TAU) * -1.6 * run + this.lag * 0.2) * DEG, 0);
    this.turn('tail4', (-bounce * 1.2 * run) * DEG, (Math.sin((s.phase - 0.14) * TAU) * -1.6 * run + this.lag * 0.16) * DEG, 0);

    // ---- neck and head: creeping, they go out in front, low and level
    if (prowl > 0 || pounce > 0) {
      const look = s.lookYaw ?? 0;
      const lookUp = s.lookPitch ?? 0;
      const n1 = -(run * 10 + prowl * 40 + pounce * 4) * DEG + lookUp * 0.25;
      const n2 = -(run * 5 + prowl * 10 - pounce * 8) * DEG + lookUp * 0.3;
      this.turn('neck1', n1, -look * 0.3, 0);
      this.turn('neck2', n2, s.lean * 8 * DEG - look * 0.35, 0);
      const level = -(hipsPitch * DEG + n1 + n2);
      this.turn('head', level * 0.92 + (run * -4 - pounce * 6) * DEG + lookUp * 0.45, s.lean * 10 * DEG - look * 0.35, -look * 0.12);
    }
    if (pounce > 0) {
      this.turn('hips', hipsPitch * DEG, 0, 0);
      this.turn('jaw', -Math.max((s.beak ?? 0) * 24, pounce * 26) * DEG, 0, 0);
    }

    // ---- wings: tucked while creeping, out for balance at speed, thrown up for the pounce
    for (const sfx of ['L', 'R'] as const) {
      const side = sfx === 'L' ? -1 : 1;
      const beat = Math.sin(s.phase * TAU * 2 + (side > 0 ? 0.6 : 0));
      const breath = Math.sin(t * 1.9) * still;
      // the inside wing dips and the outside one rises in a turn
      const bank = s.lean * -side * 12;
      const lift = run * 16 + beat * 5 * run + s.air * 38 - s.slide * 8 + sit * 14 + flinch * 34 + fan * 30 + breath * 0.8 + bank - prowl * 14 + pounce * (58 + Math.sin(t * 26) * 8);
      const sweep = run * 4 + s.air * -4 + s.slide * 18 - sit * 10 - flinch * 12 - fan * 8 + prowl * 8 - pounce * 22;
      this.turn('arm' + sfx, 0, -side * sweep * DEG, side * lift * DEG);
      this.turn('hand' + sfx, 0, -side * sweep * 0.5 * DEG, side * lift * 0.45 * DEG);
      const open = run * 12 + s.air * 26 + sit * 8 + flinch * 26 + fan * 40 - s.slide * 6 - prowl * 12 + pounce * 46;
      this.turn('fan' + sfx, 0, side * open * DEG, side * open * 0.3 * DEG);
      // the claw: up off the ground as it runs, swung down and forward to strike
      const step = sfx === 'L' ? this.legL : this.legR;
      const planted = THREE.MathUtils.smoothstep(step[3], 60, 90);
      this.turn('sickle' + sfx, (pounce * -62 + (1 - planted) * -10 * run) * DEG, 0, 0);
    }
  }
}
