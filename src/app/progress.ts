// What the player has earned, kept on the phone: the best score for each level, the hidden
// finds ever picked up, and whether a level's journal page is theirs yet. Everything here has
// to work when nothing can be kept (a private window), so every read has an answer.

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
 * While level 1 rebuilt on its song was being tried behind a test, its best score was kept apart
 * (`rr-best-1-song`). Now that it is level 1, a best made in the test counts, and so does one from
 * the level as it was: the best is the larger of the two.
 */
const tried = (level: number) => (level === 1 ? Number(get('rr-best-1-song')) || 0 : 0);

export const progress = {
  best: (level: number) => Math.max(Number(get(`rr-best-${level}`)) || 0, tried(level)),
  setBest: (level: number, score: number) => write(`rr-best-${level}`, String(Math.round(score))),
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
