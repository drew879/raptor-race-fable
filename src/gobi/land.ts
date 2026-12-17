// The ground of level 2: open sand, then a red canyon. A stand-in, built to answer how the speed
// and the canyon feel through the game's camera. The shapes are blocks on purpose: the real art
// comes after the look is settled.
//
// Like the forest's ground (src/world/terrain.ts) everything is placed in trail space: s meters
// along, u meters to the right.

import * as THREE from 'three';
import { paintMaterial } from '../render/paint';
import { materialFor } from '../world/assets';
import { fbm, hash2, smoothstep, vnoise } from '../world/noise';
import { Track, type Segment } from '../world/track';
import { COURSE, END_S, LANE, LEAD_IN, startOf, type SectionId } from './course';

/** Half the width of the trail. */
const W = 1.05;
export const CANYON_FROM = startOf('canyon');
const LAST_FROM = startOf('last');

// ---------------------------------------------------------------- the trail
// Bends are gentle: between walls this close, a tighter one would hide what is coming. At the
// canyon's narrowest the view round a bend is still over 40 m, three seconds and more.
const BENDS: Record<SectionId, { turns: number[]; slopes: number[] }> = {
  stalk: { turns: [0.1, -0.16], slopes: [-0.03, -0.05] },
  sprint: { turns: [0.3, -0.36, 0.24], slopes: [-0.09, -0.03, -0.1] },
  storm: { turns: [-0.2, 0.16], slopes: [-0.03, -0.05] },
  canyon: { turns: [0.26, -0.38, 0.38, -0.3], slopes: [-0.1, -0.07, -0.14, -0.06] },
  last: { turns: [0.3, -0.34, 0.2], slopes: [-0.1, -0.15, -0.07] },
};
/** The way down into the canyon: this long, this steep at its steepest, starting this far before the canyon does. */
const RAMP = { before: 8, length: 34, slope: -0.27 };
const SEGMENTS: Segment[] = [{ length: LEAD_IN, slope: -0.02 }];
for (const sec of COURSE.sections) {
  const { turns, slopes } = BENDS[sec.id];
  const meters = COURSE.barM[sec.bar + sec.bars] - COURSE.barM[sec.bar];
  turns.forEach((turn, i) => {
    let length = meters / turns.length;
    if (sec.id === 'storm' && i === turns.length - 1) length -= RAMP.before;
    if (sec.id === 'canyon' && i === 0) {
      // down the ramp, then on round the first bend
      SEGMENTS.push({ length: RAMP.length / 2, slope: RAMP.slope }, { length: RAMP.length / 2, slope: -0.08 });
      length -= RAMP.length - RAMP.before;
    }
    SEGMENTS.push({ length, turn, slope: slopes[i] });
  });
}
SEGMENTS.push({ length: 120, slope: -0.02 });

const hex = (h: string) => new THREE.Color(h);
const SAND_DARK = hex('#a9774a');
const SAND = hex('#cf9c63');
const SAND_PALE = hex('#e6bd86');
/** How deep the trail runs under the desert, once it is down in the canyon. */
const DEEP = 6.2;
const RED_DUST = hex('#b4653f');
const RED_PALE = hex('#d08a5c');
/** The canyon's beds of rock, from the floor up. */
const BEDS = ['#8e3f28', '#b9573a', '#9a452c', '#cf7448', '#a94e33', '#d98a5c', '#b65a3b'].map(hex);

export class Desert {
  readonly track = new Track(SEGMENTS, -0.02);
  private readonly sand = paintMaterial('ground');
  private ground: THREE.Mesh | null = null;

  /** How much of a canyon it is at s: 0 in the open, 1 between the walls. */
  private walled(s: number): number {
    return smoothstep(CANYON_FROM - 14, CANYON_FROM + 4, s);
  }

  /** How far the desert's own level stands over the trail at s: nothing in the open, then up as the trail goes down. */
  private rim(s: number): number {
    const a = CANYON_FROM - RAMP.before;
    return DEEP * smoothstep(a, a + RAMP.length + 2, s) * (1 + 0.16 * (vnoise(s * 0.035, 3.7) - 0.5));
  }

  /** Height of the ground against the trail's middle. */
  private profile(s: number, u: number): number {
    const a = Math.abs(u);
    const y = (vnoise(s * 0.9, u * 1.3) - 0.5) * 0.02;
    if (a <= W) return y - 0.03 * (1 - (a / W) ** 2);
    const d = a - W;
    // low dunes either side, rolling higher further off; flat between the walls
    const dune = (fbm(s * 0.022 + (u < 0 ? 40 : 0), u * 0.035) - 0.42) * 9 * smoothstep(2, 26, d) + 0.1 * smoothstep(0, 0.7, d);
    // the floor of the cut runs as far as the walls; past them the desert goes on at its own level
    const foot = this.wallAt(s) + 1.2;
    const over = this.rim(s) * smoothstep(foot, foot + 1.6, a);
    return y + over + dune * (1 - 0.82 * this.walled(s)) * (1 - this.walled(s) * (1 - smoothstep(foot, foot + 5, a))) + (vnoise(s * 0.4, u * 0.4) - 0.5) * 0.22 * smoothstep(0.2, 2, d);
  }

  place(s: number, u: number, lift = 0, out = new THREE.Vector3()): THREE.Vector3 {
    const t = this.track.sample(s);
    out.copy(t.pos).addScaledVector(t.right, u);
    out.y += this.profile(s, u) + lift;
    return out;
  }

  /** The way the trail faces at s; `follow` is how much of its slope to lean with. */
  basis(s: number, follow = 1): THREE.Quaternion {
    const t = this.track.sample(s);
    const z = t.tan.clone();
    z.y *= follow;
    z.normalize().negate();
    const y = new THREE.Vector3().crossVectors(z, t.right).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(t.right, y, z));
  }

  buildGround(): THREE.Mesh {
    // columns: the trail's, with the seams between the lanes picked out, then wider and wider
    const seam = LANE / 2;
    const half = [0, 0.13, seam - 0.05, seam, seam + 0.05, 0.52, LANE, 0.86, 0.97, W, 1.16, 1.34, 1.6, 2];
    for (let u = 2.5, step = 0.6; u < 95; u += step, step = Math.min(step * 1.24, 9)) half.push(u);
    const us = [...half.slice(1).reverse().map((u) => -u), ...half];
    const ds = 0.5;
    const s0 = -30;
    const rows = Math.ceil((END_S + 110 - s0) / ds) + 1;
    const cols = us.length;
    const pos = new Float32Array(rows * cols * 3);
    const paint = new Float32Array(rows * cols * 4);
    const uv = new Float32Array(rows * cols * 2);
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    const red = new THREE.Color();
    for (let r = 0; r < rows; r++) {
      const s = s0 + r * ds;
      const walled = this.walled(s);
      for (let k = 0; k < cols; k++) {
        const u = us[k];
        const i = r * cols + k;
        this.place(s, u, 0, p);
        pos.set([p.x, p.y, p.z], i * 3);
        const a = Math.abs(u);
        const n = fbm(s * 0.22, u * 0.4 + 40);
        // wind ripples across the way, so the ground is seen to go by even where it is bare
        const ripple = Math.sin(s * 3.1 + 2.6 * fbm(s * 0.3, u * 0.35) * 3 + u * 0.5) * 0.5 + 0.5;
        const onTrail = 1 - smoothstep(W - 0.1, W + 0.3, a + (vnoise(s * 1.7, u * 1.7) - 0.5) * 0.3);
        c.copy(SAND_DARK).lerp(SAND, 0.35 + 0.65 * n).lerp(SAND_PALE, 0.45 * ripple * (1 - 0.5 * onTrail));
        red.copy(RED_DUST).lerp(RED_PALE, 0.3 * ripple + 0.7 * n);
        // (red down in the cut; the desert over the rim stays sand)
        c.lerp(red, walled * 0.85 * (1 - 0.75 * smoothstep(this.wallAt(s) + 2, this.wallAt(s) + 5, a)));
        // the trail: packed and paler, with a darker broken seam between the lanes
        c.lerp(walled > 0.5 ? RED_PALE : SAND_PALE, onTrail * 0.45);
        const nearSeam = 1 - smoothstep(0.02, 0.07, Math.abs(a - seam));
        c.multiplyScalar(1 - 0.3 * nearSeam * smoothstep(0.3, 0.5, vnoise(s * 0.8, u < 0 ? 5 : 9)));
        c.multiplyScalar(1 - 0.22 * smoothstep(W - 0.12, W + 0.05, a) * (1 - smoothstep(W + 0.1, W + 0.5, a)));
        paint.set([c.r, c.g, c.b, onTrail * 0.4], i * 4);
        uv.set([u, s], i * 2);
      }
    }
    const index = new Uint32Array((rows - 1) * (cols - 1) * 6);
    let w = 0;
    for (let r = 0; r < rows - 1; r++) {
      for (let k = 0; k < cols - 1; k++) {
        const a = r * cols + k;
        const d = a + cols;
        index.set([a, a + 1, d, a + 1, d + 1, d], w);
        w += 6;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aPaint', new THREE.BufferAttribute(paint, 4));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeVertexNormals();
    this.sand.uniforms.uLanes.value.set(LANE, 0, 0.08, 0); // (the shader's own lane marks are moss: ours are in the paint)
    const mesh = new THREE.Mesh(geo, this.sand);
    mesh.frustumCulled = false;
    mesh.userData = { rows, cols, s0, ds };
    this.ground = mesh;
    return mesh;
  }

  /** Draw only the ground near the runner. */
  show(from: number, to: number) {
    if (!this.ground) return;
    const { rows, cols, s0, ds } = this.ground.userData as { rows: number; cols: number; s0: number; ds: number };
    const r0 = THREE.MathUtils.clamp(Math.floor((from - s0) / ds), 0, rows - 1);
    const r1 = THREE.MathUtils.clamp(Math.ceil((to - s0) / ds), 0, rows - 1);
    this.ground.geometry.setDrawRange(r0 * (cols - 1) * 6, (r1 - r0) * (cols - 1) * 6);
  }

  /** How far from the trail's middle the wall's foot stands: tight in the canyon, opening out for the last run. */
  private wallAt(s: number): number {
    return 2.5 + 0.6 * smoothstep(LAST_FROM - 6, LAST_FROM + 30, s);
  }

  /**
   * Block walls in beds of rock, stepped back as they rise. Most of them are the side of the cut the
   * trail runs in: four beds up to the desert's own level, where there is a ledge of sand. What
   * stands over that is set back and comes and goes, tall shoulders with open sky between them.
   */
  buildWalls(): THREE.Mesh {
    const from = CANYON_FROM - RAMP.before - 2;
    const to = END_S + 105;
    const ds = 1.5;
    const rows = Math.ceil((to - from) / ds) + 1;
    const beds = 4;
    const over = 3;
    const cols = beds * 2 + 2 + over * 2 + 2;
    const pos: number[] = [];
    const paint: number[] = [];
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    for (const side of [-1, 1]) {
      const at: THREE.Vector3[][] = [];
      const color: THREE.Color[][] = [];
      for (let r = 0; r < rows; r++) {
        const s = from + r * ds;
        const t = this.track.sample(s);
        const rim = this.rim(s);
        const walled = smoothstep(CANYON_FROM - 4, CANYON_FROM + 40, s);
        // the part over the desert: blocks of it, each side its own, some of them missing
        const mass = Math.floor(s / 13 + (side > 0 ? 0.4 : 0));
        const there = hash2(mass, side * 3 + 11);
        const above = (there < 0.34 ? 0.25 : 2.2 + 5.2 * there) * walled;
        const line: THREE.Vector3[] = [];
        const shade: THREE.Color[] = [];
        const put = (u: number, y: number, bed: number, dark: number) => {
          p.copy(t.pos).addScaledVector(t.right, side * u);
          p.y += y;
          line.push(p.clone());
          c.copy(bed < 0 ? SAND : BEDS[bed % BEDS.length]).multiplyScalar(dark * (0.86 + 0.28 * vnoise(s * 0.5, bed * 3.1 + side)));
          shade.push(c.clone());
        };
        let out = this.wallAt(s);
        for (let b = 0; b < beds; b++) {
          // each bed juts or sits back in blocks of its own length
          const block = Math.floor(s / (5 + 2 * hash2(b, 31)) + b * 0.37);
          const jut = 0.55 * hash2(block, b * 17 + (side > 0 ? 5 : 91));
          const y0 = (b / beds) ** 1.1 * rim - (b === 0 ? 0.6 : 0);
          const y1 = ((b + 1) / beds) ** 1.1 * rim;
          put(out + jut, y0, b, 0.8);
          put(out + jut, y1, b, 1.12);
          out += 0.12 + 0.24 * hash2(b, 77);
        }
        // the ledge, at the desert's level
        put(out + 0.35, rim + 0.04, -1, 1);
        out += 1.1 + 1.5 * hash2(mass, side * 5 + 29);
        put(out, rim + 0.1, -1, 0.94);
        for (let b = 0; b < over; b++) {
          const y0 = rim + (b / over) * above;
          const y1 = rim + ((b + 1) / over) * above;
          put(out, y0, b + 4, 0.84);
          put(out + 0.12, y1, b + 4, 1.12);
          out += 0.4 + 0.7 * hash2(mass, b * 7 + 41);
        }
        put(out + 7, rim + above + 0.2, 1, 1);
        put(out + 30, rim - 1.5, 3, 0.9);
        at.push(line);
        color.push(shade);
      }
      for (let r = 0; r < rows - 1; r++) {
        for (let k = 0; k < cols - 1; k++) {
          const quad: [number, number][] = side > 0 ? [[r, k], [r, k + 1], [r + 1, k], [r, k + 1], [r + 1, k + 1], [r + 1, k]] : [[r, k], [r + 1, k], [r, k + 1], [r, k + 1], [r + 1, k], [r + 1, k + 1]];
          for (const [i, j] of quad) {
            const v = at[i][j];
            const q = color[i][j];
            pos.push(v.x, v.y, v.z);
            paint.push(q.r, q.g, q.b, 1);
          }
        }
      }
    }
    return block(pos, paint);
  }

  /** Flat-topped hills far off, so the open desert has somewhere to be running to. */
  buildMesas(center: THREE.Vector3, bearing: number): THREE.Mesh {
    const pos: number[] = [];
    const paint: number[] = [];
    const nor: number[] = [];
    const c = new THREE.Color();
    for (let i = 0; i < 15; i++) {
      const a = bearing + (i - 7) * 0.36 + (hash2(i, 3) - 0.5) * 0.26;
      const far = 420 + 520 * hash2(i, 9);
      const high = (26 + 46 * hash2(i, 5)) * (far / 600);
      const wide = (60 + 130 * hash2(i, 7)) * (far / 600);
      const dir = new THREE.Vector3(Math.sin(a), 0, -Math.cos(a));
      const side = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const x = [-0.5, -0.36, -0.3, 0.27, 0.36, 0.52].map((k) => k * wide);
      const y = [0, 0.55, 1, 0.97, 0.5, 0].map((k) => k * high);
      c.copy(BEDS[i % BEDS.length]);
      const put = (k: number, low: boolean) => {
        const v = center.clone().addScaledVector(dir, far).addScaledVector(side, x[k]);
        pos.push(v.x, low ? center.y - 160 : center.y - 12 + y[k], v.z);
        nor.push(-dir.x, 0.3, -dir.z);
        paint.push(c.r, c.g, c.b, low ? 1 : 0.3 + 0.45 * ((far - 420) / 520));
      };
      for (let k = 0; k < 5; k++) for (const [j, low] of [[k, false], [k + 1, false], [k, true], [k + 1, false], [k + 1, true], [k, true]] as [number, boolean][]) put(j, low);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 4));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    const mesh = new THREE.Mesh(geo, paintMaterial('ridge'));
    mesh.frustumCulled = false;
    return mesh;
  }
}

/** A faceted mesh in the rock paint. */
function block(pos: number[], paint: number[]): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 4));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, materialFor('rock'));
  mesh.frustumCulled = false;
  return mesh;
}

