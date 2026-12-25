// Level 2's on-screen controls: the count, the finds, pause, and the pause sheet. The same look as
// level 1's (src/game/hud.ts). In the game itself a run ends on the results screen.
//
// For testing (`test`: a page opened straight on the level, or ?test) there is more: a row of
// sections to start from, so one part can be played again and again, the switches for the
// middle's layout and the Protoceratops, the sound's timing, and an end sheet with a result to copy.

import { BUILD } from '../app/build';
import { currentFps, fitLine, isStandalone, lateFrames } from '../app/viewport';

export interface GobiHudHooks {
  /** Show the test controls. */
  test: boolean;
  sections: { name: string }[];
  soundOn(): boolean;
  onSound(on: boolean): void;
  onPause(): void;
  onResume(): void;
  /** Start from a section, counted from 0. */
  onStart(section: number): void;
  /** The middle's layout: the harder one, or as it was. */
  harder(): boolean;
  onHarder(yes: boolean): void;
  /** Whether the Protoceratops is in it. */
  quarry(): boolean;
  onQuarry(yes: boolean): void;
  /** How late the phone's sound is, and what has been added by hand, in milliseconds. */
  timing(): { lag: number; told: number; base: number; nudge: number };
  onNudge(ms: number): void;
  onHome?: () => void;
  quality?(): string;
}

export interface Tally {
  title: string;
  lines: { name: string; got: number; of: number; bumps: number }[];
  got: number;
  of: number;
  finds: number;
  bumps: number;
  /** The section it was started from. */
  from: number;
  harder: boolean;
}

export interface GobiHud {
  setAmber(n: number): void;
  setFinds(found: boolean[]): void;
  /** The small line that says which part this is. */
  where(text: string): void;
  hint(text: string | null): void;
  flash(): void;
  setPaused(on: boolean): void;
  markSound(): void;
  finish(tally: Tally | null): void;
  waiting(on: boolean): void;
}

export function makeGobiHud(root: HTMLElement, hooks: GobiHudHooks): GobiHud {
  const chips = hooks.sections.map((s, i) => `<button data-from="${i}">${s.name}</button>`).join('');
  root.innerHTML = `
    <div class="hud">
      <div class="chip amber-count"><span class="drop"></span><span class="n">0</span></div>
      <div class="chip finds" aria-label="Hidden finds"></div>
      <span class="g-where"></span>
      <button class="chip pause" aria-label="Pause" style="margin-left:auto"><span></span><span></span></button>
    </div>
    <div class="g-flash"></div>
    <div class="hint" hidden></div>
    <div class="sheet g-wait" hidden>
      <h2>Gobi Desert</h2>
      <p>Velociraptor on the hunt</p>
      <button class="big" data-from="0"><span>Run!</span></button>
    </div>
    <div class="sheet g-pause" hidden>
      <h2>Paused</h2>
      <button class="big g-resume"><span>Keep running</span></button>
      <button class="big ghost" data-from="0"><span>Start over</span></button>
      <button class="big ghost g-home"><span>Home</span></button>
      <p class="g-label g-test">Start from</p>
      <div class="g-sections g-test">${chips}</div>
      <div class="setting"><span>Sound</span><div class="tabs words g-sound"><button>On</button><button>Off</button></div></div>
      <div class="setting g-test"><span>Middle, next start</span><div class="tabs words g-middle"><button>Harder</button><button>As it was</button></div></div>
      <div class="setting g-test"><span>Protoceratops</span><div class="tabs words g-quarry"><button>On</button><button>Off</button></div></div>
      <p class="g-label g-late g-test"></p>
      <div class="g-sections g-test"><button data-nudge="10">Guitar sounds late</button><button data-nudge="-10">Guitar sounds early</button></div>
      <small class="g-about g-test"></small>
    </div>
    <div class="sheet g-end" hidden>
      <h2></h2>
      <p class="g-big"></p>
      <table></table>
      <button class="big g-again"><span>Again</span></button>
      <div class="g-sections">${chips}</div>
      <button class="big ghost g-home"><span>Home</span></button>
      <button class="g-copy">Copy my result</button>
    </div>`;
  const q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const press = (el: HTMLElement, fn: () => void) =>
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      fn();
    });
  const sheets = { wait: q('.g-wait'), pause: q('.g-pause'), end: q('.g-end') };
  if (!hooks.test) for (const el of root.querySelectorAll<HTMLElement>('.g-test')) el.style.display = 'none';
  let from = 0;
  let copyText = '';
  press(q('.pause'), hooks.onPause);
  press(q('.g-resume'), hooks.onResume);
  press(q('.g-again'), () => hooks.onStart(from));
  for (const el of root.querySelectorAll<HTMLElement>('[data-from]')) press(el, () => hooks.onStart(Number(el.dataset.from)));
  for (const el of root.querySelectorAll<HTMLElement>('.g-home')) {
    el.hidden = !hooks.onHome;
    press(el, () => hooks.onHome?.());
  }
  const tabs = [...q('.g-sound').children] as HTMLElement[];
  const markSound = () => tabs.forEach((el, i) => el.classList.toggle('on', (i === 0) === hooks.soundOn()));
  tabs.forEach((el, i) =>
    press(el, () => {
      hooks.onSound(i === 0);
      markSound();
    }),
  );
  const middle = [...q('.g-middle').children] as HTMLElement[];
  const markMiddle = () => middle.forEach((el, i) => el.classList.toggle('on', (i === 0) === hooks.harder()));
  middle.forEach((el, i) =>
    press(el, () => {
      hooks.onHarder(i === 0);
      markMiddle();
    }),
  );
  const chased = [...q('.g-quarry').children] as HTMLElement[];
  const markQuarry = () => chased.forEach((el, i) => el.classList.toggle('on', (i === 0) === hooks.quarry()));
  chased.forEach((el, i) =>
    press(el, () => {
      hooks.onQuarry(i === 0);
      markQuarry();
    }),
  );
  const markNudge = () => {
    const { nudge } = hooks.timing();
    q('.g-late').textContent = `Sound timing: ${nudge === 0 ? 'as the phone says' : `${Math.abs(nudge)} ms ${nudge > 0 ? 'earlier' : 'later'}`}`;
  };
  for (const el of root.querySelectorAll<HTMLElement>('[data-nudge]'))
    press(el, () => {
      hooks.onNudge(Number(el.dataset.nudge));
      markNudge();
    });
  // (copying is only allowed from a finished tap)
  q('.g-copy').addEventListener('click', () => {
    const say = (text: string) => (q('.g-copy').textContent = text);
    navigator.clipboard?.writeText(copyText).then(() => say('Copied'), () => say('Could not copy')) ?? say('Could not copy');
  });

  const amber = q('.amber-count .n');
  const drop = q('.amber-count .drop');
  const where = q('.g-where');
  const hint = q('.hint');
  return {
    setAmber(n) {
      amber.textContent = String(n);
      if (n > 0) drop.animate?.([{ transform: 'scale(1.6)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
    },
    setFinds(found) {
      q('.finds').innerHTML = found.map((f) => `<i class="${f ? 'on' : ''}"></i>`).join('');
    },
    where(text) {
      if (where.textContent !== text) where.textContent = text;
    },
    hint(text) {
      hint.hidden = !text;
      if (text) hint.textContent = text;
    },
    flash() {
      q('.g-flash').animate?.([{ opacity: 0.34 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
    },
    markSound,
    waiting(on) {
      sheets.wait.hidden = !on;
    },
    setPaused(on) {
      sheets.pause.hidden = !on;
      if (!on) return;
      markSound();
      markMiddle();
      markQuarry();
      markNudge();
      q('.g-about').textContent = `Level 2 · build ${BUILD} · ${currentFps().toFixed(0)} fps · ${isStandalone() ? 'Home Screen' : 'browser'}${hooks.quality ? ` · ${hooks.quality()}` : ''}\n${lateFrames()}\n${fitLine()}`;
    },
    finish(t) {
      sheets.end.hidden = !t;
      if (!t) return;
      from = t.from;
      const share = t.of ? Math.round((100 * t.got) / t.of) : 0;
      q('.g-end h2').textContent = t.title;
      q('.g-big').textContent = `${t.got} of ${t.of} pieces, ${share}%`;
      q('.g-end table').innerHTML =
        '<tr><th></th><th>Amber</th><th>Bumps</th></tr>' + t.lines.map((l) => `<tr><td>${l.name}</td><td>${l.got} of ${l.of}</td><td>${l.bumps}</td></tr>`).join('');
      q('.g-copy').textContent = 'Copy my result';
      copyText =
        `LEVEL 2 ROUGH RUN, build ${BUILD}\n${t.from ? `From ${hooks.sections[t.from].name}` : 'From the start'}: ${t.got} of ${t.of} pieces (${share}%), ${t.finds} of 3 blue finds, ${t.bumps} bumps\n` +
        t.lines.map((l) => `- ${l.name}: ${l.got}/${l.of}${l.bumps ? `, ${l.bumps} bumps` : ''}`).join('\n') +
        `\nMiddle: ${t.harder ? 'harder' : 'as it was'}. ${((s) => `Sound ${s.lag} ms behind (phone says ${s.told}, buffer ${s.base}, nudged ${s.nudge})`)(hooks.timing())}\n${currentFps().toFixed(0)} fps. ${lateFrames()}`;
    },
  };
}
