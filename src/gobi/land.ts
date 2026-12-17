// The ground of level 2: open dunes, then a red canyon cut down into them, and the buttes far off.
// The canyon is sandstone the way the Flaming Cliffs are: beds that lie level however the trail
// runs, hard ones standing out and soft ones eaten back, with bays, buttresses and overhangs, dark
// streaks where rain has run down, and sand banked up at the foot.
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

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const hex = (h: string) => new THREE.Color(h);
const SAND_DARK = hex('#a9774a');
const SAND = hex('#cf9c63');
const SAND_PALE = hex('#e6bd86');
/** How deep the trail runs under the desert, once it is down in the canyon. */
const DEEP = 6.2;
const RED_DUST = hex('#b4653f');
const RED_PALE = hex('#d08a5c');
/** The canyon's beds of rock, from the floor up. */
const BEDS = ['#8e3f28', '#b9573a', '#9a452c', '#cf7448', '#a94e33', '#d98a5c', '#b65a3b', '#e2a06c', '#a24a30'].map(hex);
const VARNISH = hex('#4a2420');

export class Desert {
  readonly track = new Track(SEGMENTS, -0.02);
  private readonly sand = paintMaterial('ground');
  private ground: THREE.Mesh | null = null;
  private walls: THREE.Mesh | null = null;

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
    // (a dune has an edge to it: the wind piles one side up gently and the other falls away)
    const wave = fbm(s * 0.017 + u * 0.011 + (u < 0 ? 40 : 0), u * 0.02 + 7);
    const crest = (1 - Math.abs(2 * wave - 1)) ** 2.2;
    const dune = ((fbm(s * 0.022 + (u < 0 ? 40 : 0), u * 0.035) - 0.42) * 7 + 4.2 * crest - 1.0) * smoothstep(2.5, 24, d) + 0.1 * smoothstep(0, 0.7, d);
    // the floor of the cut runs as far as the walls; past them the desert goes on at its own level
    const bank = this.walled(s) * 0.62 * smoothstep(W + 0.35, this.wallAt(s) + 0.5, a) * (0.35 + 0.9 * vnoise(s * 0.16, u < 0 ? 3 : 8));
    const foot = this.wallAt(s) + 1.2;
    const over = this.rim(s) * smoothstep(foot, foot + 1.6, a);
    return y + over + bank + dune * (1 - 0.82 * this.walled(s)) * (1 - this.walled(s) * (1 - smoothstep(foot, foot + 5, a))) + (vnoise(s * 0.4, u * 0.4) - 0.5) * 0.22 * smoothstep(0.2, 2, d);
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

  /** Draw only the ground, and the walls, near the runner. */
  show(from: number, to: number) {
    if (this.walls) {
      const w = this.walls.userData as { from: number; ds: number; rows: number; each: number };
      const a = THREE.MathUtils.clamp(Math.floor((from - w.from) / w.ds), 0, w.rows - 1);
      const b = THREE.MathUtils.clamp(Math.ceil((to - w.from) / w.ds), 0, w.rows - 1);
      this.walls.geometry.setDrawRange(a * w.each, (b - a) * w.each);
      this.walls.visible = b > a;
    }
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
   * How far back from its line the cliff stands, s along the trail and y over the sand under it.
   * `level`: the same height in the world, since the beds lie level and the trail runs downhill.
   */
  private cliff(s: number, y: number, level: number, side: number, rim: number): number {
    const at = level / 0.92 + 40;
    const bed = Math.floor(at);
    const f = at - bed;
    const hard = hash2(bed, 17);
    // hard beds stand out and soft ones are eaten back, and no bed is the same all the way along
    let out = 0.42 * (1 - hard) * (0.5 + 0.9 * vnoise(s * 0.11, bed * 2.3 + side * 9));
    out += 0.16 * smoothstep(0.16, 0.0, f) + 0.10 * smoothstep(0.9, 1, f); // the seams
    // blocks have dropped out here and there
    out += 0.34 * smoothstep(0.62, 0.70, hash2(Math.floor(s / 1.9 + bed * 0.37), bed * 5 + (side > 0 ? 3 : 71)));
    // buttresses and the bays between them
    const bay = fbm(s * 0.052, side * 5.3 + 2);
    out += 1.7 * smoothstep(0.46, 0.72, bay) * (0.55 + 0.45 * smoothstep(0, rim, y));
    // a hollow worn into the foot, under an overhang
    const hollow = smoothstep(0.60, 0.74, vnoise(s * 0.045 + 5, side * 3.1));
    out += 1.5 * hollow * Math.exp(-(((y - 1.1) / 1.25) ** 2));
    // cracks that run from top to bottom
    out += 0.42 * Math.max(0, 1 - Math.abs(vnoise(s * 0.62, side * 2.7) - 0.5) * 16) * smoothstep(0.1, 0.5, y / rim);
    return out + 0.085 * y;
  }

  /** The canyon: a cut as deep as the desert stands over the trail, a ledge of sand, and what still stands above. */
  buildWalls(): THREE.Mesh {
    const from = CANYON_FROM - RAMP.before - 2;
    const to = END_S + 105;
    const ds = 0.8;
    const rows = Math.ceil((to - from) / ds) + 1;
    const low = 11;
    const high = 8;
    const lines: { at: THREE.Vector3[]; color: THREE.Color[] }[][] = [[], []];
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    for (const [w, side] of [-1, 1].entries()) {
      for (let r = 0; r < rows; r++) {
        const s = from + r * ds;
        const t = this.track.sample(s);
        const rim = this.rim(s);
        const walled = smoothstep(CANYON_FROM - 4, CANYON_FROM + 40, s);
        // what stands over the desert comes and goes: tall shoulders with open sky between them
        const mass = smoothstep(0.44, 0.60, fbm(s * 0.034 + 11, side * 8.1));
        const above = (0.5 + (5.6 + 3.4 * vnoise(s * 0.05, side * 4.4)) * mass) * walled;
        const back = this.wallAt(s);
        const at: THREE.Vector3[] = [];
        const color: THREE.Color[] = [];
        const put = (u: number, y: number, kind: 'rock' | 'sand', shade = 1) => {
          p.copy(t.pos).addScaledVector(t.right, side * u);
          p.y += y;
          at.push(p.clone());
          const bed = Math.floor(p.y / 0.92 + 40);
          c.copy(BEDS[((bed * 5) % BEDS.length + BEDS.length) % BEDS.length]).lerp(BEDS[(((bed + 3) * 7) % BEDS.length + BEDS.length) % BEDS.length], 0.35);
          if (kind === 'sand') c.copy(SAND).lerp(SAND_PALE, 0.3 + 0.4 * vnoise(s * 0.4, u));
          else {
            // rain has run down from the ledges and left dark streaks
            const streak = smoothstep(0.60, 0.80, vnoise(s * 0.75, side * 6.6)) * smoothstep(0.15, 0.85, y / Math.max(rim, 1));
            c.lerp(VARNISH, 0.55 * streak);
          }
          c.multiplyScalar(shade * (0.90 + 0.22 * vnoise(s * 0.7, p.y * 0.8 + side)));
          color.push(c.clone());
        };
        for (let k = 0; k < low; k++) {
          const y = k === 0 ? -0.7 : (k / (low - 1)) * rim;
          const off = this.cliff(s, Math.max(0, y), t.pos.y + y, side, Math.max(1, rim));
          put(back + off * smoothstep(0, 3, rim), y, 'rock', 0.84 + 0.2 * clamp01(y / Math.max(1, rim)));
        }
        const edge = back + this.cliff(s, rim, t.pos.y + rim, side, Math.max(1, rim)) * smoothstep(0, 3, rim);
        put(edge + 0.5, rim + 0.10, 'sand');
        const step = edge + 1.3 + 2.4 * vnoise(s * 0.07, side * 2.2 + 4);
        put(step, rim + 0.22, 'sand', 0.95);
        for (let k = 1; k <= high; k++) {
          const y = rim + (k / high) * above;
          const off = this.cliff(s + 31, y - rim, t.pos.y + y, side, 8) * 0.9;
          put(step + off * Math.min(1, above / 3), y, 'rock', 0.94 + 0.14 * (k / high));
        }
        put(step + 6.5, rim + above + 0.35, 'sand');
        put(step + 34, rim - 1.2, 'sand', 0.9);
        lines[w].push({ at, color });
      }
    }
    // row by row along the trail, both sides together, so only what is near can be drawn (see `show`)
    const pos: number[] = [];
    const paint: number[] = [];
    const cols = lines[0][0].at.length;
    for (let r = 0; r < rows - 1; r++) {
      for (const w of [0, 1]) {
        const a = lines[w][r];
        const b = lines[w][r + 1];
        for (let k = 0; k < cols - 1; k++) {
          const quad: [typeof a, number][] = w ? [[a, k], [a, k + 1], [b, k], [a, k + 1], [b, k + 1], [b, k]] : [[a, k], [b, k], [a, k + 1], [a, k + 1], [b, k], [b, k + 1]];
          for (const [line, j] of quad) {
            pos.push(line.at[j].x, line.at[j].y, line.at[j].z);
            paint.push(line.color[j].r, line.color[j].g, line.color[j].b, 1);
          }
        }
      }
    }
    this.walls = block(pos, paint);
    this.walls.userData = { from, ds, rows, each: (cols - 1) * 12 };
    return this.walls;
  }

  /** Flat-topped hills far off, so the open desert has somewhere to be running to. */
  buildMesas(center: THREE.Vector3, bearing: number): THREE.Mesh {
    const pos: number[] = [];
    const paint: number[] = [];
    const nor: number[] = [];
    // three ranks, the farthest first: long low tables, then buttes, then lone towers
    const ranks = [
      { n: 8, far: [950, 1250], high: [26, 70], wide: [170, 360], mist: 0.76 },
      { n: 8, far: [560, 820], high: [30, 96], wide: [56, 150], mist: 0.56 },
      { n: 9, far: [330, 480], high: [16, 50], wide: [12, 46], mist: 0.38 },
    ];
    ranks.forEach((rank, n) => {
      for (let i = 0; i < rank.n; i++) {
        const q = (k: number) => hash2(i * 13 + n * 101, k);
        const a = bearing + ((i + 0.5 + (q(3) - 0.5) * 0.9) / rank.n - 0.5) * 5.6;
        const far = rank.far[0] + (rank.far[1] - rank.far[0]) * q(9);
        const high = rank.high[0] + (rank.high[1] - rank.high[0]) * q(5);
        const wide = rank.wide[0] + (rank.wide[1] - rank.wide[0]) * q(7);
        const dir = new THREE.Vector3(Math.sin(a), 0, -Math.cos(a));
        const side = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        // the outline: a skirt of fallen rock, a cliff, a top that steps down here and there
        const line: [number, number][] = [[-0.5 - 0.22 * high / wide, 0], [-0.5, 0.40], [-0.485, 0.46]];
        const steps = 4 + Math.floor(q(11) * 4);
        let y = 0.82 + 0.18 * q(12);
        for (let k = 0; k <= steps; k++) {
          const x = -0.47 + (0.94 * k) / steps;
          line.push([x, y]);
          if (k < steps && q(20 + k) > 0.45) {
            y = k === steps - 1 ? 0.62 : 0.66 + 0.34 * q(40 + k);
            line.push([x + 0.012 + 0.03 * q(60 + k), y]);
          }
        }
        line.push([0.485, 0.44], [0.5, 0.37], [0.5 + 0.26 * high / wide, 0]);
        const put = (x: number, h: number, tone: THREE.Color, mist: number) => {
          const v = center.clone().addScaledVector(dir, far).addScaledVector(side, x * wide);
          pos.push(v.x, center.y - 12 + h * high, v.z);
          nor.push(-dir.x, 0.3, -dir.z);
          paint.push(tone.r, tone.g, tone.b, mist);
        };
        const top = BEDS[(i * 2 + n) % BEDS.length].clone();
        const foot = top.clone().lerp(SAND, 0.45);
        // bands across the face, so it reads as beds of rock even through the haze
        const cuts = [-12, 0.0, 0.36, 0.44, 0.58, 0.66, 0.80, 0.86, 1.02];
        for (let k = 0; k < line.length - 1; k++) {
          const [x0, h0] = line[k];
          const [x1, h1] = line[k + 1];
          for (let b = 0; b < cuts.length - 1; b++) {
            const lo = cuts[b];
            const hi = cuts[b + 1];
            if (Math.max(h0, h1) <= lo) continue;
            const tone = b < 2 ? foot : b % 2 ? top.clone().multiplyScalar(1.28) : top.clone().multiplyScalar(0.78);
            const m = rank.mist + (b < 2 ? 0.16 * (1 - Math.max(0, lo) / 0.4) : 0) - 0.03 * b * 0.3;
            const a0 = Math.min(h0, hi);
            const a1 = Math.min(h1, hi);
            const b0 = Math.min(h0, lo);
            const b1 = Math.min(h1, lo);
            for (const [x, h] of [[x0, a0], [x1, a1], [x0, b0], [x1, a1], [x1, b1], [x0, b0]]) put(x, h, tone, clamp01(m));
          }
        }
      }
    });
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

