// Types for song-course.mjs, so the game can read the rebuilt level's layout.
import type { Level } from './course.mjs';

export const SPEED: number;
export const LANE: number;
export const EGG: { startLead: number; closing: number; closingFar: number; bump: number; warnAt: number; lostAt: number };
/** A piece of amber that knows what it plays. */
export interface SongAmber {
  s: number;
  lane: number;
  lift: number;
  kind: 'amber' | 'run' | 'land' | 'row';
  /** On one side of the island only. */
  route: 'L' | 'R' | null;
  /** The note, as it sounds, and whether it rings on to the next. */
  midi?: number;
  long?: boolean;
  /** Its place in a row the fans sweep: 0 left, 1 middle, 2 right. */
  third?: number;
}
export interface SongBar {
  /** Where the bar begins, in meters from the start of the chase, and how far apart its beats are. */
  m: number;
  stride: number;
  /** How much of the band plays it, 0 to 3, and the parts that come and go that it has. */
  level: number;
  parts: string[];
}
export interface SongLevel extends Omit<Level, 'amber'> {
  amber: SongAmber[];
  song: { bars: SongBar[]; end: number; pulse: number; amber: { left: number; right: number } };
}
/** `layout` is song-course.json, as make-course.mjs writes it. */
export function build(layout: unknown): SongLevel;
