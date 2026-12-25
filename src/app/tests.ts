// Test switches kept on this phone and set from Settings.
// The installed app can't be given a link, so a switch that is on is written onto the address
// before the game reads it, and the game sees the same `?clips` and `?end` a test link would carry
// (docs/cutscenes.md). With every switch off the game is as it was.
//
// `song` is level 1 rebuilt on its song (docs/NOTES.md, "Level 1, rebuilt on its song"): the level
// is laid out as the game's code loads, before anything is written onto the address, so it asks
// `testOn` and does not read the address itself.

const KEY = 'rr-tests1';

export const TESTS = [
  { name: 'clips', label: 'Test: ending clips' },
  { name: 'end', label: 'Test: jump to end' },
  { name: 'song', label: 'Test: new level 1' },
] as const;
export type TestName = (typeof TESTS)[number]['name'];

function stored(): Set<string> {
  try {
    return new Set((localStorage.getItem(KEY) ?? '').split(',').filter(Boolean));
  } catch {
    return new Set(); // (storage can be shut: then the switches stay off)
  }
}

/** Whether a test is on: switched on here, or asked for on the link. */
export const testOn = (name: TestName): boolean => stored().has(name) || new URLSearchParams(location.search).has(name);

/** Write the switches that are on onto the address. Call it before anything reads the address. */
export function applyTests() {
  const on = stored();
  if (!on.size) return;
  const url = new URL(location.href);
  let changed = false;
  for (const { name } of TESTS) {
    if (on.has(name) && !url.searchParams.has(name)) {
      url.searchParams.set(name, '');
      changed = true;
    }
  }
  if (changed) history.replaceState(null, '', url);
}

/** Switch a test on or off and start the app again, since a level reads its switches as it loads. */
export function setTest(name: TestName, on: boolean) {
  const now = stored();
  if (on) now.add(name);
  else now.delete(name);
  try {
    localStorage.setItem(KEY, [...now].join(','));
  } catch {
    return;
  }
  // (start from a clean address: the switches that are still on are written back onto it)
  const url = new URL(location.href);
  for (const test of TESTS) url.searchParams.delete(test.name);
  location.replace(url);
}
