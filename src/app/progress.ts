// What the player has earned, kept on the phone: the best score for each level, the hidden
// finds ever picked up, and whether a level's journal page is theirs yet. Everything here has
// to work when nothing can be kept (a private window), so every read has an answer.

import { testOn } from './tests';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: it lasts for this visit only */
    kept.set(key, value);
  }
};
/** What could not be written, for the rest of this visit. */
const kept = new Map<string, string>();
const get = (key: string) => kept.get(key) ?? read(key);

/** How many levels the game has. */
export const LEVELS = 2;

/**
 * While level 1 rebuilt on its song is being tried (app/tests.ts), its best score is kept apart:
 * the new level has more amber and more obstacles, so a best from it could never be beaten in the
 * level 1 the game still has. Finds and the journal page are the same in both, and are shared.
 */
const bestKey = (level: number) => (level === 1 && testOn('song') ? 'rr-best-1-song' : `rr-best-${level}`);

export const progress = {
  best: (level: number) => Number(get(bestKey(level))) || 0,
  setBest: (level: number, score: number) => write(bestKey(level), String(Math.round(score))),
  /** Which of a level's three hidden finds have ever been picked up. */
  finds: (level: number): boolean[] => {
    const bits = get(`rr-finds-${level}`) ?? '';
    return [0, 1, 2].map((i) => bits[i] === '1');
  },
  /** Add the finds of one run to the ones already found. */
  addFinds(level: number, found: boolean[]) {
    const had = progress.finds(level);
    write(`rr-finds-${level}`, [0, 1, 2].map((i) => (had[i] || found[i] ? '1' : '0')).join(''));
  },
  /** A level's journal page is earned by finishing the level. */
  page: (level: number) => get(`rr-page-${level}`) === '1',
  earnPage: (level: number) => write(`rr-page-${level}`, '1'),  /** A level opens when the one before it has been finished. */
  open: (level: number) => level <= 1 || get(`rr-page-${level - 1}`) === '1',
  /** The newest level that is open: what PLAY starts. */
  newest: () => {
    let level = 1;
    while (level < LEVELS && progress.open(level + 1)) level++;
    return level;
  },
};
