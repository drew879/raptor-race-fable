// Prints the rebuilt level's numbers and runs its rule checks.  Run:  node docs/level-1/check-song.mjs
import fs from 'node:fs';
import { build, check, stats, KIND_NAME } from './song-course.mjs';

const layout = JSON.parse(fs.readFileSync(new URL('./song-course.json', import.meta.url), 'utf8'));
const level = build(layout);
console.log(stats(level));
let bad = 0;
for (const c of check(level)) {
  if (!c.ok) bad++;
  console.log(c.ok ? 'ok  ' : 'FAIL', c.rule, '->', c.value);
}
const bar = (m) => { const b = level.song.bars; let i = 0; while (i + 1 < b.length && b[i + 1].m <= m + 1e-6) i++; return `bar ${i + 1}, beat ${((m - b[i].m) / b[i].stride + 1).toFixed(2).replace(/\.?0+$/, '')}`; };
console.log(level.rows.map((r) => `${String(r.s).padStart(6)} m  ${bar(r.swipe ?? r.s).padEnd(18)} ${r.parts.map((p) => `${KIND_NAME[p.kind]}${r.move === 'around' ? ` in lane ${p.lanes.join(',')}` : ''}`).join(' + ')}${r.branch ? ` (${r.branch} of the island)` : ''}`).join('\n'));
if (bad) process.exit(1);
