// The light and the air of each section: sunset over open sand, a lower sun for the sprint, the
// dust of the storm, dusk in the canyon, night for the last run. First guesses, for the rough
// level: the look is still to be settled with concept frames.
//
// A mood is a whole style (src/render/styles.ts) laid over the forest's. The values a style sets
// are read back once for each mood, and as the runner goes from one section to the next the two
// sets are blended and written straight to the shaders.

import * as THREE from 'three';
import { world } from '../render/paint';
import { postUniforms } from '../render/post';
import { applyStyle, STYLES, type Style } from '../render/styles';
import { smoothstep } from '../world/noise';
import { fxUniforms } from '../world/fx';
import { skyUniforms } from '../world/sky';
import { startOf, type SectionId } from './course';

type Look = Pick<Style, 'sun' | 'skyAmb' | 'groundAmb' | 'shadeTint' | 'fog' | 'grade' | 'sky' | 'mist' | 'final'>;
const open = { density: 0.004, base: -20, falloff: 0.05, max: 0.96, glowPower: 5, ridgeMist: 1 };
const LOOKS: Record<SectionId, Look> = {
  stalk: {
    sun: { color: '#ffc98a', power: 1.35 }, skyAmb: '#a9a9c4', groundAmb: '#b08f70', shadeTint: '#c4bfe6',
    fog: { ...open, color: '#e2b48c', sun: '#ffd48c', haze: 0.0032, glow: 1 },
    grade: [1.08, 1, 1.15], sky: { zenith: '#7291b4', horizon: '#f7c08c', glow: '#ff9a4a', params: [1.7, 8, 0.6, 0.7] }, mist: 0.4, final: [1.04, 1.05, 0.28],
  },
  sprint: {
    sun: { color: '#ffb36e', power: 1.4 }, skyAmb: '#a596bd', groundAmb: '#b0805c', shadeTint: '#c8b2e4',
    fog: { ...open, color: '#e09c70', sun: '#ffbd68', haze: 0.0034, glow: 1 },
    grade: [1.1, 1, 1.18], sky: { zenith: '#6c76ab', horizon: '#f5a56c', glow: '#ff8038', params: [1.6, 7, 0.7, 0.8] }, mist: 0.4, final: [1.06, 1.06, 0.28],
  },
  storm: {
    sun: { color: '#e8bb84', power: 0.6 }, skyAmb: '#b9a184', groundAmb: '#a48660', shadeTint: '#e2cdb2',
    // (thick on purpose: what is in the way only shows about ten meters off, and the amber's glow, which shines through, is what there is to go by)
    fog: { ...open, density: 0.012, color: '#b98a5c', sun: '#cf9f68', haze: 0.125, glow: 0.45, ridgeMist: 5, max: 0.995 },
    grade: [0.92, 1, 1], sky: { zenith: '#a97d52', horizon: '#ba8c5e', glow: '#cf9f68', params: [1.2, 4, 0.22, 0] }, mist: 1, final: [1, 1.02, 0.34],
  },
  canyon: {
    sun: { color: '#ff9a62', power: 1.15 }, skyAmb: '#9a86b4', groundAmb: '#a2684e', shadeTint: '#bda0da',
    fog: { ...open, color: '#b06a62', sun: '#ff9b5c', haze: 0.006, glow: 0.8 },
    grade: [1.1, 1.02, 1.2], sky: { zenith: '#4f5796', horizon: '#ff9468', glow: '#ff7f42', params: [1.5, 6, 0.8, 0] }, mist: 0.4, final: [1.06, 1.06, 0.3],
  },
  last: {
    sun: { color: '#b4c8f8', power: 0.66 }, skyAmb: '#5a68ac', groundAmb: '#57497a', shadeTint: '#9aa2ea',
    fog: { ...open, color: '#33284f', sun: '#6a5fa0', haze: 0.0062, glow: 0.5, ridgeMist: 1.1 },
    grade: [0.98, 1.05, 1.14], sky: { zenith: '#070b24', horizon: '#2a2350', glow: '#a9bdf0', params: [2.4, 70, 0.4, 1] }, mist: 0.3, final: [1.02, 1.06, 0.3],
  },
};

/** Every value a style sets that a mood changes. */
const LIVE: { value: unknown }[] = [
  world.uSunColor, world.uSkyAmb, world.uGroundAmb, world.uShadeTint, world.uFogColor, world.uFogSun, world.uFog, world.uHaze, world.uDapple, world.uGrade,
  skyUniforms.uZenith, skyUniforms.uHorizon, skyUniforms.uSunGlow, skyUniforms.uSkyParams, skyUniforms.uNight, fxUniforms.uMistAmount, postUniforms.uFinal,
];
type Shot = number[][];
const read = (): Shot => LIVE.map((u) => (typeof u.value === 'number' ? [u.value] : (u.value as THREE.Color).toArray()));

/** Where each section's air takes over, and how many meters it takes. The storm rolls in and lifts over a longer stretch. */
const TURNS: { id: SectionId; from: number; over: number }[] = [
  { id: 'sprint', from: startOf('sprint') - 8, over: 30 },
  { id: 'storm', from: startOf('storm') - 12, over: 22 },
  { id: 'canyon', from: startOf('canyon') - 24, over: 24 }, // (the dust lifts as the ground falls away, so the way down is seen)
  { id: 'last', from: startOf('last') - 24, over: 44 },
];

export class Moods {
  private shots = new Map<SectionId, Shot>();

  constructor() {
    for (const [id, look] of Object.entries(LOOKS) as [SectionId, Look][]) {
      // (no canopy here, so no broken light on the ground)
      applyStyle({ ...STYLES[0], ...look, dapple: [0, 0.2, 0.13, 1] });
      skyUniforms.uNight.value = id === 'last' ? 1 : 0;
      this.shots.set(id, read());
    }
  }

  /** Set the light for a place on the trail. */
  set(s: number, cameraY: number) {
    let before: SectionId = 'stalk';
    let now: SectionId = 'stalk';
    let k = 1;
    for (const turn of TURNS) {
      if (s < turn.from) break;
      before = now;
      now = turn.id;
      k = smoothstep(turn.from, turn.from + turn.over, s);
    }
    const from = this.shots.get(before)!;
    const to = this.shots.get(now)!;
    LIVE.forEach((u, i) => {
      const a = from[i];
      const b = to[i];
      if (typeof u.value === 'number') u.value = a[0] + (b[0] - a[0]) * k;
      else (u.value as THREE.Color).fromArray(a.map((x, j) => x + (b[j] - x) * k));
    });
    // (the mist's floor rides along with the camera: see uFog in paint.ts)
    world.uFog.value.y += cameraY;
  }
}
