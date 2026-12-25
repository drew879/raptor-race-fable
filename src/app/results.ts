// The results screen: what a finished level comes to. A page of the notebook (Drew's art, in
// art/results), with everything that changes from run to run set on it as live type: the
// level's name, the three rows of the score, the score, and what comes next.
//
// How it reads was settled in Drew's review of the mock-up (docs/NOTES.md, "Art from Drew's
// review"): the rows land one at a time, each with what was earned and what it was worth big
// and the "x 10" small and faint; the score comes last, as their sum, and counts up as they
// land. Nothing is ever taken away: a bump just means one obstacle fewer cleared.
//
// This belongs to the whole game. What is a level's own is in `LEVEL` below and in what `show()` is given.

import type { RunResult } from '../game/run';
import { PAGES } from './journal';
import { progress } from './progress';

const art = (name: string) => `${import.meta.env.BASE_URL}art/${name}`;
/** What each level puts on the page: its sketch, its page in the journal, and what comes after it. */
const LEVEL: Record<number, { sketch: string; thumb: string; next: { art: string; name: string; where: string; soon: boolean } }> = {
  1: { sketch: 'results-chick.webp', thumb: 'journal-jehol-thumb.webp', next: { art: 'results-next-gobi.webp', name: 'Velociraptor', where: 'in the Gobi Desert', soon: false } },
  2: { sketch: 'results-pounce.webp', thumb: 'journal-gobi-thumb.webp', next: { art: 'results-next-more.webp', name: 'More raptors', where: 'coming soon', soon: true } },
};
/** What each thing is worth. */
export const WORTH = { amber: 10, find: 250, cleared: 25 };
const num = (n: number) => Math.round(n).toLocaleString('en-US');

export interface ResultsHooks {
  /** Each is told which level the results are for, counted from 1. */
  again(level: number): void;
  /** On from here: the next level, or home after the last one there is. */
  next(level: number): void;
  /** Open the journal at the page this level earned. */
  page(level: number): void;
  /** A bell. `up` raises a tap's note a step or two, so three in a row climb. */
  bell(kind: 'tap' | 'go' | 'back', up?: number): void;
}

export interface Results {
  /** True while the results cover the game. */
  readonly up: boolean;
  show(run: RunResult): void;
}

export function makeResults(parent: HTMLElement, hooks: ResultsHooks): Results {
  const root = document.createElement('div');
  root.className = 'results gone';
  root.innerHTML = `
    <img class="r-page" src="${art('results-page.webp')}" alt="">
    <div class="r-body">
      <header class="r-top r-in">
        <div class="r-name"><small></small><h1></h1><em class="r-note"></em></div>
        <img class="r-chick" alt="">
      </header>
      <section class="r-panel r-in">
        <div class="r-row" data-row="amber">
          <img class="r-icon" src="${art('results-amber.webp')}" alt="Amber">
          <b class="r-earned"></b><i class="r-times">&times; ${WORTH.amber}</i><b class="r-worth"></b>
        </div>
        <div class="r-row" data-row="finds">
          <span class="r-finds" aria-label="Hidden finds">${[0, 1, 2].map((i) => `<img alt="" style="--i:${i}">`).join('')}</span>
          <i class="r-times">&times; ${WORTH.find}</i><b class="r-worth"></b>
        </div>
        <div class="r-row" data-row="cleared">
          <img class="r-icon" src="${art('results-log.webp')}" alt="Obstacles cleared">
          <b class="r-earned"></b><i class="r-times">&times; ${WORTH.cleared}</i><b class="r-worth"></b>
        </div>
        <div class="r-total"><span>Score</span><i class="r-stamp">Clean run!</i><b></b></div>
        <small class="r-best"></small>
      </section>
      <div class="r-lower">
        <div class="r-new r-in"><span>New page!</span><div class="r-card"><img alt=""></div></div>
        <div class="r-next r-in">
          <img alt="">
          <div class="r-next-text"><small>Next</small><b></b><span></span></div>
        </div>
      </div>
      <div class="r-buttons r-in">
        <button class="f-chip r-again"><span>Again</span></button>
        <button class="f-plate r-next-button"><span>Next</span></button>
      </div>
    </div>`;
  parent.appendChild(root);

  // every level's pictures are fetched now, so that none of them arrives after its screen has
  for (const own of Object.values(LEVEL)) for (const name of [own.sketch, own.thumb, own.next.art]) new Image().src = art(name);
  for (const page of PAGES) for (const find of page.finds) new Image().src = art(find.art);

  const q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const rows = [...root.querySelectorAll<HTMLElement>('.r-row')];
  const total = q('.r-total b');
  let up = false;
  let timers: number[] = [];
  let frame = 0;
  let finish: (() => void) | null = null;
  let level = 1;

  const press = (el: HTMLElement, fn: () => void) => {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      fn();
    });
  };
  const leave = (then: () => void) => {
    for (const t of timers) clearTimeout(t);
    cancelAnimationFrame(frame);
    finish = null;
    up = false;
    root.classList.add('gone');
    then();
  };
  press(q('.r-again'), () => {
    hooks.bell('go');
    leave(() => hooks.again(level));
  });
  press(q('.r-next-button'), () => {
    hooks.bell('back');
    leave(() => hooks.next(level));
  });
  press(q('.r-card'), () => {
    hooks.bell('tap');
    hooks.page(level);
  });
  // a tap anywhere else while the rows are still landing puts everything in place at once
  root.addEventListener('pointerdown', () => finish?.());

  return {
    get up() {
      return up;
    },
    show(run) {
      const found = run.finds.filter(Boolean).length;
      const worth = [run.amber * WORTH.amber, found * WORTH.find, run.cleared * WORTH.cleared];
      const score = worth[0] + worth[1] + worth[2];
      const clean = run.cleared >= run.obstacles;
      level = run.number ?? 1;
      const own = LEVEL[level] ?? LEVEL[1];
      const best = progress.best(level);
      if (score > best) progress.setBest(level, score);
      // the page is earned by finishing, and the finds stay found
      const firstTime = !progress.page(level);
      progress.earnPage(level);
      progress.addFinds(level, run.finds);
      q('.r-new span').textContent = firstTime ? 'New page!' : 'Your page';

      // what is this level's own
      q('.r-name small').textContent = `Level ${level}`;
      q('.r-name h1').textContent = run.level;
      q('.r-note').textContent = run.note ?? '';
      q('.r-note').hidden = !run.note;
      q<HTMLImageElement>('.r-chick').src = art(own.sketch);
      q<HTMLImageElement>('.r-card img').src = art(own.thumb);
      const finds = PAGES.find((p) => p.level === level)?.finds ?? [];
      [...q('.r-finds').children].forEach((el, i) => ((el as HTMLImageElement).src = art(finds[i]?.art ?? '')));
      q<HTMLImageElement>('.r-next > img').src = art(own.next.art);
      q('.r-next-text b').textContent = own.next.name;
      q('.r-next-text span').textContent = own.next.where;
      q('.r-next').classList.toggle('soon', own.next.soon);
      q('.r-next-button span').textContent = own.next.soon ? 'Home' : 'Next';

      rows[0].querySelector('.r-earned')!.textContent = num(run.amber);
      rows[2].querySelector('.r-earned')!.textContent = num(run.cleared);
      [...q('.r-finds').children].forEach((el, i) => el.classList.toggle('missing', !run.finds[i]));
      q('.r-best').textContent = score > best ? (best > 0 ? `New best! It was ${num(best)}` : 'Your first score') : `Best ${num(best)}`;
      for (const el of root.querySelectorAll('.shown, .final, .bump')) el.classList.remove('shown', 'final', 'bump');
      rows.forEach((row) => (row.querySelector('.r-worth')!.textContent = ''));
      total.textContent = '0';
      q('.r-stamp').hidden = !clean;

      // ---- one thing at a time
      let shown = 0; // the score so far
      const count = (el: Element, from: number, to: number, ms: number, also?: (v: number) => void) => {
        const t0 = performance.now();
        const tick = () => {
          const k = Math.min(1, (performance.now() - t0) / ms);
          const v = from + (to - from) * (1 - (1 - k) ** 3);
          el.textContent = num(v);
          also?.(v);
          if (k < 1) frame = requestAnimationFrame(tick);
        };
        tick();
        // (and the right number at the end whatever happens to the frames in between)
        timers.push(
          window.setTimeout(() => {
            el.textContent = num(to);
            also?.(to);
          }, ms + 80),
        );
      };
      const land = (i: number) => {
        rows[i].classList.add('shown');
        hooks.bell('tap', i);
        const before = shown;
        shown += worth[i];
        count(rows[i].querySelector('.r-worth')!, 0, worth[i], 340, (v) => (total.textContent = num(before + v)));
        // the score jumps a little as each row is added to it
        total.classList.remove('bump');
        void total.offsetWidth;
        total.classList.add('bump');
      };
      // (Drew, build 53: "slightly livelier animation when the rows populate", and "a tad faster")
      const steps: [number, () => void][] = [
        [120, () => root.querySelectorAll('.r-top, .r-panel').forEach((el) => el.classList.add('shown'))],
        [560, () => land(0)],
        [1160, () => land(1)],
        [1760, () => land(2)],
        [2400, () => {
          q('.r-total').classList.add('shown', 'final');
          q('.r-best').classList.add('shown');
          if (clean) q('.r-stamp').classList.add('shown');
          hooks.bell('go');
        }],
        [2900, () => q('.r-new').classList.add('shown')],
        [3200, () => q('.r-next').classList.add('shown')],
        [3500, () => q('.r-buttons').classList.add('shown')],
      ];
      for (const t of timers) clearTimeout(t);
      timers = steps.map(([at, fn]) => window.setTimeout(fn, at));
      timers.push(window.setTimeout(() => (finish = null), 3600));
      finish = () => {
        finish = null;
        for (const t of timers) clearTimeout(t);
        cancelAnimationFrame(frame);
        for (const el of root.querySelectorAll('.r-in, .r-row, .r-total, .r-best, .r-stamp')) el.classList.add('shown');
        rows.forEach((row, i) => (row.querySelector('.r-worth')!.textContent = num(worth[i])));
        total.textContent = num(score);
      };
      up = true;
      root.classList.remove('gone');
    },
  };
}
