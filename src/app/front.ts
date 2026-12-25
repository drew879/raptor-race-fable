// What the player sees before a run: the loading screen and the home screen. Plain HTML above
// everything else. The painting and the name are Drew's art (art/home, made small for the web by
// art/make-web.sh); the buttons are built here, so they can change without new art.
//
// This belongs to the whole game, not to any one level: nothing here is Jehol Forest's.

import '@fontsource/bebas-neue/400.css';
import type { Choice } from '../audio/sound';
import { BUILD } from './build';
import { choiceRows } from './choices';
import { PAGES } from './journal';
import { fetchLoader, makeLoader } from './loader';
import { progress } from './progress';
import { setTest, testOn, TESTS, type TestName } from './tests';

const art = (name: string) => `${import.meta.env.BASE_URL}art/${name}`;

export interface FrontHooks {
  /** PLAY, or a level picked from the list (counted from 1). Called inside the tap. */
  play(level: number): void;
  /** A bell for a tap: `go` starts a run, `back` closes something. */
  bell(kind: 'tap' | 'go' | 'back'): void;
  /** Open the Field Journal. */
  journal(): void;
  soundOn(): boolean;
  setSound(on: boolean): void;
  /** Sounds on trial, to switch between here (the band). */
  choices(): Choice[];
}

export interface Front {
  /** True while the loading screen or the home screen covers the game. */
  readonly up: boolean;
  /** The game is ready: fill the find to the top, then show the home screen. */
  ready(hooks: FrontHooks): Promise<void>;
  /** Back to the home screen from a run. */
  showHome(): void;
}

/** What the Levels sheet says of each level, and its small painting (art/levels). */
const LEVEL_ROWS = [
  { level: 1, name: 'Jehol Forest', line: 'Caudipteryx and the runaway egg', art: 'level-jehol-forest.webp' },
  { level: 2, name: 'Gobi Desert', line: 'Velociraptor on the hunt', art: 'level-gobi-desert.webp' },
];
/** A line of brown ink, drawn by hand. */
const RULE =
  '<svg class="f-rule" viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden="true"><path d="M2 4.5 C 40 2.5, 90 6, 150 4 S 250 2.5, 298 5" /></svg>';
const num = (n: number) => Math.round(n).toLocaleString('en-US');

const GEAR =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.3 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.600 11a7.6 7.6 0 0 0 0 2l-2 1.600 2 3.400 2.400-1a7.600 7.600 0 0 0 1.700 1l.300 2.500h4l.300-2.500a7.600 7.600 0 0 0 1.700-1l2.400 1 2-3.400zM13 15.200a3.200 3.200 0 1 1 0-6.400 3.200 3.200 0 0 1 0 6.400z"/></svg>';

export function makeFront(parent: HTMLElement): Front {
  const root = document.createElement('div');
  root.className = 'front';
  root.innerHTML = `
    <div class="f-home" hidden>
      <img class="f-bg" src="${art('home-background.webp')}" alt="">
      <div class="f-shade"></div>
      <img class="f-title" src="${art('home-title.webp')}" alt="Raptor Race">
      <div class="f-buttons">
        <button class="f-plate f-play"><span>Play</span></button>
        <div class="f-pair">
          <button class="f-chip f-levels"><span>Levels</span></button>
          <button class="f-chip f-journal"><span>Journal</span></button>
        </div>
        <div class="f-pair end"><button class="f-chip f-gear" aria-label="Settings">${GEAR}</button></div>
      </div>
      <div class="f-paper f-levels-sheet" hidden>
        <img class="f-paper-bg" src="${art('levels-sheet.webp')}" alt="">
        <div class="f-paper-in">
          <h2><span>Levels</span>${RULE}</h2>
          ${LEVEL_ROWS.map(
            (row) => `
          <button class="f-row" data-level="${row.level}">
            <img class="f-vig" src="${art(row.art)}" alt="">
            <span class="f-row-text">
              <span class="f-row-name"><b>${row.level}</b><strong>${row.name}</strong></span>
              <em></em>
              <span class="f-row-foot"><span class="f-row-finds">${[0, 1, 2].map(() => '<img alt="">').join('')}</span><small></small><i class="f-tag"><span>Play</span></i></span>
            </span>
          </button>
          ${RULE}`,
          ).join('')}
          <div class="f-row soon">
            <span class="f-vig f-unknown">?</span>
            <span class="f-row-text"><span class="f-row-name"><b>${LEVEL_ROWS.length + 1}</b><em>More raptors coming</em></span></span>
          </div>
          <button class="f-chip f-close"><span>Back</span></button>
        </div>
      </div>
      <div class="sheet f-settings-sheet" hidden>
        <h2>Settings</h2>
        <div class="setting"><span>Sound</span><div class="tabs words sound-tabs"><button>On</button><button>Off</button></div></div>
        <div class="f-choices"></div>
        ${TESTS.map((t) => `<div class="setting"><span>${t.label}</span><div class="tabs words test-tabs" data-test="${t.name}"><button>On</button><button>Off</button></div></div>`).join('')}
        <button class="big ghost f-close"><span>Back</span></button>
        <small class="f-about">Raptor Race &middot; build ${BUILD}</small>
      </div>
    </div>`;
  const loader = makeLoader('forest');
  root.prepend(loader.el);
  parent.appendChild(root);

  const q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const home = q('.f-home');
  let up = true;
  let hooks: FrontHooks | null = null;

  // A tap answers on the way down, like the game's own buttons, so nothing feels late.
  const press = (el: HTMLElement, fn: () => void) => {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      fn();
    });
  };
  const sheets = [q('.f-levels-sheet'), q('.f-settings-sheet')];
  const open = (sheet: HTMLElement | null) => {
    for (const s of sheets) s.hidden = s !== sheet;
    home.classList.toggle('behind', sheet !== null);
    // (each is a sheet of paper laid over the painting: the buttons go right out of its way)
    home.classList.toggle('papered', sheet !== null);
  };
  const play = (which: number) => {
    hooks?.bell('go');
    open(null);
    root.classList.add('gone');
    up = false;
    hooks?.play(which);
  };
  // PLAY is the newest level that is open; the others are in the list
  press(q('.f-play'), () => play(progress.newest()));
  const levels = [...root.querySelectorAll<HTMLElement>('[data-level]')];
  /** A level opens when the one before it has been finished: say so on its row. */
  const markLevels = () => {
    for (const el of levels) {
      const level = Number(el.dataset.level);
      const row = LEVEL_ROWS.find((r) => r.level === level)!;
      const open = progress.open(level);
      el.classList.toggle('locked', !open);
      el.querySelector('em')!.textContent = open ? row.line : `Finish ${LEVEL_ROWS[level - 2].name} first`;
      // what has been done there: the finds ever picked up, and the best score
      const found = progress.finds(level);
      const finds = PAGES.find((p) => p.level === level)?.finds ?? [];
      [...el.querySelectorAll<HTMLImageElement>('.f-row-finds img')].forEach((img, i) => {
        img.src = art(finds[i]?.art ?? '');
        img.classList.toggle('missing', !found[i]);
      });
      const best = progress.best(level);
      el.querySelector('small')!.textContent = best > 0 ? `Best ${num(best)}` : 'Not run yet';
    }
  };
  markLevels();
  for (const el of levels)
    press(el, () => {
      if (el.classList.contains('locked')) return hooks?.bell('back');
      play(Number(el.dataset.level));
    });
  press(q('.f-journal'), () => {
    hooks?.bell('tap');
    hooks?.journal();
  });
  for (const [button, sheet] of [['.f-levels', sheets[0]], ['.f-gear', sheets[1]]] as const) {
    press(q(button), () => {
      hooks?.bell('tap');
      markLevels();
      open(sheet);
    });
  }
  for (const el of root.querySelectorAll<HTMLElement>('.f-close')) {
    press(el, () => {
      hooks?.bell('back');
      open(null);
    });
  }
  const soundTabs = [...q('.sound-tabs').children] as HTMLElement[];
  const markSound = (on: boolean) => soundTabs.forEach((el, i) => el.classList.toggle('on', (i === 0) === on));
  soundTabs.forEach((el, i) =>
    press(el, () => {
      hooks?.setSound(i === 0);
      markSound(i === 0);
      hooks?.bell('tap');
    }),
  );

  // test switches (app/tests.ts): the app starts again with the switch as set
  for (const tabs of root.querySelectorAll<HTMLElement>('.test-tabs')) {
    const name = tabs.dataset.test as TestName;
    const on = testOn(name);
    ([...tabs.children] as HTMLElement[]).forEach((el, i) => {
      el.classList.toggle('on', (i === 0) === on);
      press(el, () => {
        if ((i === 0) !== on) setTest(name, i === 0);
      });
    });
  }

  const loaded = (src: string) =>
    new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = img.onerror = () => resolve();
      img.src = src;
    });
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  return {
    get up() {
      return up;
    },
    async ready(h) {
      hooks = h;
      markSound(h.soundOn());
      choiceRows(q('.f-choices'), h.choices(), press, () => h.bell('tap'));
      // the home screen's own pictures have to be in hand before it is shown (but not for ever)
      await Promise.race([Promise.all([loaded(art('home-background.webp')), loaded(art('home-title.webp'))]), wait(4000)]);
      await loader.top();
      home.hidden = false;
      await loader.leave();
      fetchLoader('desert');
    },
    showHome() {
      open(null);
      up = true;
      root.classList.remove('gone');
    },
  };
}
