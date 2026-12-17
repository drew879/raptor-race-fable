// Poses the Protoceratops (art/protoceratops.py) in code. No baked animations: each foot is given
// a path over the ground and the leg is bent to reach it, so a planted foot stays put at any
// speed, from a walk to a flat-out gallop, whatever the body above it is doing.

import * as THREE from 'three';
import type { SkinnedModel } from '../world/assets';
import { Poser } from './bones';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

interface Limb {
  names: [string, string, string, string];
  seg: [number, number, number];
  /** From straight down, positive = forward, as the model is built. */
  rest: [number, number, number, number];
  /** Which way the middle joint bends: the knee forward, the elbow back. */
  bend: 1 | -1;
}
const HIND: Limb = { names: ['thigh', 'shin', 'meta', 'toes'], seg: [0.255, 0.24, 0.1], rest: [22, -34, 12, 88], bend: 1 };
const FORE: Limb = { names: ['uarm', 'farm', 'hand', 'fing'], seg: [0.185, 0.185, 0.062], rest: [-28, 14, 6, 88], bend: -1 };
/** The last joint of a planted foot sits this far off the ground. */
const SOLE = 0.026;

/** Meters to a full stride at a given speed (the same rule as the runner's: see rig.ts). */
export function protoStride(speed: number): number {
  const hip = 0.56;
  return 2.3 * hip * Math.pow(Math.max(speed, 0.05) ** 2 / (9.81 * hip), 0.3);
}

export interface ProtoState {
  /** Stride phase, 0..1. Advance it by distance / protoStride(speed). */
  phase: number;
  speed: number;
  /** 0 standing, about 0.35 walking, 1 galloping. */
  run: number;
  /** 0..1, head down to the ground, cropping plants. */
  graze?: number;
  /** 0..1, head thrown up, listening. */
  alert?: number;
  /** 0..1, turned to fight: sat back on its haunches, frill up, beak open. */
  rear?: number;
  /** 0..1, off the ground over something. */
  air?: number;
  /** 0..1, down on its chest with its legs folded. */
  down?: number;
  lean?: number;
  lookYaw?: number;
  lookPitch?: number;
  beak?: number;
  blink?: number;
  idle?: number;
}

const smooth = (x: number) => x * x * (3 - 2 * x);

export class ProtoRig extends Poser {
  private hipsY: number;
  private hipsZ: number;
  private at = new THREE.Vector3();
  private lag = 0;
  private clock = 0;

  constructor(model: SkinnedModel) {
    super(model);
    const hips = this.joint('hips').bone;
    this.hipsY = hips.position.y;
    this.hipsZ = hips.position.z;
  }

  /**
   * Bend a leg so its foot joint comes to `reach` meters ahead of where the leg hangs from and
   * `height` off the ground. `heel` is the angle of the foot bone; `base` how far the body the leg
   * hangs from is already pitched.
   */
  private limb(l: Limb, sfx: string, reach: number, height: number, heel: number, toe: number, base: number) {
    this.where(l.names[0] + sfx, this.at);
    const [a, b, c] = l.seg;
    const down = this.at.y - height - c * Math.cos(heel);
    const ahead = reach - c * Math.sin(heel);
    const far = THREE.MathUtils.clamp(Math.hypot(down, ahead), Math.abs(a - b) + 0.02, (a + b) * 0.998);
    const aim = Math.atan2(ahead, Math.max(0.02, down));
    const open = Math.acos(THREE.MathUtils.clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1));
    const t1 = aim + l.bend * open;
    const shut = Math.acos(THREE.MathUtils.clamp((b * b + far * far - a * a) / (2 * b * far), -1, 1));
    const t2 = aim - l.bend * shut;
    const d = [t1, t2, heel, toe].map((v, i) => v - l.rest[i] * DEG);
    this.turn(l.names[0] + sfx, d[0] - base);
    this.turn(l.names[1] + sfx, d[1] - d[0]);
    this.turn(l.names[2] + sfx, d[2] - d[1]);
    this.turn(l.names[3] + sfx, d[3] - d[2]);
  }

  pose(s: ProtoState) {
    const { graze = 0, alert = 0, rear = 0, air = 0, down = 0, lean = 0, lookYaw = 0, lookPitch = 0, beak = 0 } = s;
    const t = s.idle ?? 0;
    const dt = Math.min(0.1, Math.max(0, t - this.clock));
    this.clock = t;
    const moving = Math.min(1, s.run * 3);
    const gallop = smooth(THREE.MathUtils.clamp((s.run - 0.4) / 0.5, 0, 1));
    const still = 1 - moving;
    const breath = Math.sin(t * 1.5);
    const ph = s.phase;

    // ---- the body. Galloping, it rocks: the rump comes up as the front feet land
    const rock = Math.sin((ph - 0.12) * TAU);
    const bob = Math.sin((ph + 0.16) * TAU);
    const hips = this.joint('hips').bone;
    const lift = gallop * (0.035 + bob * 0.035) + (1 - gallop) * moving * Math.cos(ph * 2 * TAU) * 0.008 - rear * 0.13 - graze * 0.012 - down * 0.36 + breath * 0.003 * still;
    hips.position.y = this.hipsY + lift;
    hips.position.z = this.hipsZ + rear * 0.06;
    const hipsPitch = (gallop * (rock * 7 - 1) + rear * 17 - graze * 3 + air * 4) * DEG;
    const sway = (1 - gallop) * moving * Math.sin(ph * TAU);
    this.turn('hips', hipsPitch, sway * 3 * DEG - lean * 12 * DEG, (sway * 3 - lean * 9) * DEG);
    const chestPitch = (gallop * rock * -3 - graze * 5 + rear * 9 + alert * 3 + breath * 0.5 * still) * DEG;
    this.turn('chest', chestPitch, (-sway * 4 - lean * 6) * DEG, -sway * 3 * DEG);

    // ---- legs. A gallop: the hind feet land one just after the other, then the front two. A walk:
    // one foot at a time, hind then front on the same side
    const stride = protoStride(Math.max(s.speed, 0.6));
    const duty = THREE.MathUtils.lerp(0.64, 0.3, gallop);
    const along = Math.min(stride * duty, THREE.MathUtils.lerp(0.36, 0.6, gallop));
    const legs: [Limb, 'L' | 'R', number, number][] = [
      [HIND, 'L', 0, 0],
      [HIND, 'R', 0.5, 0.13],
      [FORE, 'L', 0.25, 0.42],
      [FORE, 'R', 0.75, 0.56],
    ];
    for (const [l, sfx, walkAt, runAt] of legs) {
      const hind = l === HIND;
      const side = sfx === 'L' ? -1 : 1;
      const p = (((ph - THREE.MathUtils.lerp(walkAt, runAt, gallop)) % 1) + 1) % 1;
      let reach: number;
      let up = 0;
      let heel: number;
      let toe = 88 * DEG;
      const bias = hind ? 0.03 : 0.0;
      if (p < duty) {
        const k = p / duty;
        reach = bias + along * (0.5 - k);
        // the heel comes up as the foot pushes off
        const push = smooth(Math.max(0, (k - 0.5) / 0.5));
        heel = (12 - push * (hind ? 44 : 34)) * DEG;
        toe = (88 - push * 18) * DEG;
        up = push * 0.02;
      } else {
        const k = (p - duty) / (1 - duty);
        const e = smooth(k);
        reach = bias + along * (e - 0.5);
        up = Math.sin(Math.PI * k) * THREE.MathUtils.lerp(0.07, hind ? 0.2 : 0.17, gallop) + (1 - k) * 0.02;
        heel = THREE.MathUtils.lerp((hind ? -32 : -22) - gallop * 34 * Math.sin(Math.PI * Math.min(1, k * 1.4)), 16, smooth(Math.max(0, (k - 0.35) / 0.65))) * DEG;
        toe = THREE.MathUtils.lerp(20, 84, smooth(Math.max(0, (k - 0.3) / 0.7))) * DEG;
      }
      // standing: square, each foot where the model has it
      const restAt = l.seg[0] * Math.sin(l.rest[0] * DEG) + l.seg[1] * Math.sin(l.rest[1] * DEG) + l.seg[2] * Math.sin(l.rest[2] * DEG);
      let sreach = restAt + (hind ? side * 0.03 : side * -0.035);
      let sheel = l.rest[2] * DEG;
      if (graze > 0 && !hind) sreach += (side * 0.1 + 0.03) * graze;
      if (rear > 0) sreach += hind ? rear * 0.15 : rear * (0.06 + side * 0.07);
      reach = THREE.MathUtils.lerp(sreach, reach, moving);
      heel = THREE.MathUtils.lerp(sheel, heel, moving);
      toe = THREE.MathUtils.lerp(88 * DEG, toe, moving);
      up *= moving;
      if (rear > 0 && !hind) up += rear * (side > 0 ? 0.13 : 0.02) * (1 + Math.sin(t * 5 + side) * 0.25);
      if (air > 0) {
        // gathered up, front feet tucked and hind feet trailing
        reach = THREE.MathUtils.lerp(reach, hind ? -0.16 : 0.1, air);
        heel = THREE.MathUtils.lerp(heel, (hind ? -58 : -46) * DEG, air);
        toe = THREE.MathUtils.lerp(toe, 10 * DEG, air);
        up = THREE.MathUtils.lerp(up, hind ? 0.16 : 0.19, air);
      }
      if (down > 0) {
        reach = THREE.MathUtils.lerp(reach, hind ? 0.16 : 0.2, down);
        heel = THREE.MathUtils.lerp(heel, (hind ? -10 : 30) * DEG, down);
        toe = THREE.MathUtils.lerp(toe, 90 * DEG, down);
      }
      this.limb(l, sfx, reach, SOLE + up, heel, toe, hipsPitch + (hind ? 0 : chestPitch));
    }

    // ---- neck and head: held level and steady over the rocking body; down to graze; up to listen
    const chew = graze * Math.max(0, Math.sin(t * 7)) * (0.5 + 0.5 * Math.sin(t * 0.9));
    const crop = graze * Math.sin(t * 1.15) * 5;
    const neck = (graze * -38 + crop + alert * 20 + rear * -24 + gallop * (4 - rock * 3) - down * 4) * DEG + lookPitch * 0.4;
    this.turn('neck', neck, -lookYaw * 0.4 - sway * 3 * DEG, 0);
    const body = hipsPitch + chestPitch;
    const head = -body * 0.85 + (graze * -20 - crop * 0.4 + alert * -4 + rear * -14 + gallop * 2 + down * 8) * DEG + lookPitch * 0.6;
    this.turn('head', head, -lookYaw * 0.6 - lean * 10 * DEG, -lookYaw * 0.12 + Math.sin(t * 0.7) * 1.5 * DEG * still);
    this.turn('jaw', -Math.max(beak * 24, chew * 9) * DEG);
    if (this.model.eye) this.model.eye.uniforms.uBlink.value = s.blink ?? 0;

    // ---- tail: heavy, hung from the hips; up and stiff at a gallop
    this.lag += (lean * 16 - this.lag) * (1 - Math.exp(-dt / 0.15));
    const tail = -body * 0.5 + (gallop * (-16 + rock * 5) - rear * 10 - alert * 6 + graze * 2 - down * 10) * DEG;
    const wag = (Math.sin(t * 0.9) * 5 * still + sway * 7 + gallop * Math.sin(ph * TAU) * 4 + this.lag) * DEG;
    this.turn('tail1', tail, wag);
    this.turn('tail2', tail * 0.45, wag * 0.9 + Math.sin((ph - 0.1) * TAU) * gallop * 3 * DEG);
    this.turn('tail3', tail * 0.3 + gallop * rock * 4 * DEG, wag * 0.9);
  }
}
