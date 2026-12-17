// Level 2, the Gobi: the course the game runs, read from docs/level-2/course.json, which is the
// song page's own layout on Drew's picks (docs/level-2/make-course.mjs writes it).
//
// The song is the clock here, not the ground: a place in the level is a time in the song, `t`
// seconds from the top, and the ground goes by at whatever speed that section's beats ask for
// (3 m a beat in the stalk, 4 in the middle, 5 in the last run, where the music is quicker too).

import data from '../../docs/level-2/course.json';

export interface Piece {
  t: number;
  m: number;
  lane: number;
  kind: 'amber' | 'run' | 'land' | 'find';
  /** Over a jump: how high in the arc it hangs, 0 to 1. */
  up?: number;
  /** The canyon's synth plays this one, not the guitar. */
  synth?: boolean;
}
export interface Rock {
  t: number;
  m: number;
  lanes: number[];
}
export type SectionId = 'stalk' | 'sprint' | 'storm' | 'canyon' | 'last';
interface Course {
  script: string;
  seconds: number;
  meters: number;
  sections: { id: SectionId; name: string; bar: number; bars: number }[];
  barT: number[];
  barM: number[];
  pieces: Piece[];
  jumps: { off: number; t: number; m: number }[];
  slides: { in: { t: number; m: number }; out: { t: number; m: number } }[];
  rocks: Rock[];
  /** The same pieces with more lane changes in the sprint and the canyon: a lane for each, and its own rocks. */
  harder: { lanes: number[]; rocks: Rock[] };
}
export const COURSE = data as unknown as Course;

export const LANE = 0.68;
/** The trail starts this far behind the song's first beat. */
export const LEAD_IN = 12;
/** Where the pounce comes down. */
export const END_S = LEAD_IN + COURSE.meters;

const BARS = COURSE.barT.length - 1;
/** The bar the song is in at `t`, counted from 0. */
export function barAt(t: number): number {
  let lo = 0;
  let hi = BARS - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (COURSE.barT[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
/** Meters a second in a bar. */
export const speedOf = (bar: number): number => (COURSE.barM[bar + 1] - COURSE.barM[bar]) / (COURSE.barT[bar + 1] - COURSE.barT[bar]);
/** Seconds to a sixteenth note in a bar. */
export const sixteenthOf = (bar: number): number => (COURSE.barT[bar + 1] - COURSE.barT[bar]) / 16;
/** Where on the trail the song is at `t`. After the pounce the runner slides to a stop. */
export function placeAt(t: number): number {
  if (t <= 0) return LEAD_IN;
  if (t >= COURSE.seconds) return END_S + speedOf(BARS - 1) * 0.32 * (1 - Math.exp(-(t - COURSE.seconds) / 0.32));
  const b = barAt(t);
  return LEAD_IN + COURSE.barM[b] + (t - COURSE.barT[b]) * speedOf(b);
}
/** A meter mark of the course, on the trail. */
export const on = (m: number): number => LEAD_IN + m;
export const sectionAt = (bar: number): Course['sections'][number] => COURSE.sections.find((s) => bar < s.bar + s.bars) ?? COURSE.sections[COURSE.sections.length - 1];
/** Where a section begins on the trail. */
export const startOf = (id: SectionId): number => on(COURSE.barM[COURSE.sections.find((s) => s.id === id)!.bar]);
