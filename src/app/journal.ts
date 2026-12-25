// The Field Journal: the notebook the player fills in. A level's page is earned by finishing
// the level, and each hidden find, once picked up in a run, is stuck in at the foot of the page
// and opens a small card of its own.
//
// Each page is painted art with its handwriting painted in (art/journal). What changes is set
// over it here: the row of finds, on the blank paper the art leaves for it, the way back, on the
// arrow painted in the page's corner, and the tabs that turn to the other pages.
//
// The cards' facts were checked on 2026-11-18 (Jehol) and 2026-12-25 (Gobi); see the notes. Jehol's
// real pieces of amber came from Myanmar and Spain, not from Jehol, and each card says where.

import { progress } from './progress';

const art = (name: string) => `${import.meta.env.BASE_URL}art/${name}`;

interface Find {
  art: string;
  name: string;
  text: string;
  real: string;
}
interface Page {
  level: number;
  place: string;
  art: string;
  alt: string;
  /** Where the page's blank foot is, for the row of finds: percent of the page's height. */
  row: { top: number; height: number };
  /** The three hidden finds, in the order the level numbers them. */
  finds: Find[];
}

export const PAGES: Page[] = [
  {
    level: 1,
    place: 'Jehol Forest',
    art: 'journal-jehol-page.webp',
    alt: 'Caudipteryx, Jehol Forest: the journal page',
    row: { top: 80.5, height: 16.5 },
    finds: [
      {
        art: 'find-feathered-tail.webp',
        name: "A dinosaur's tail",
        text: 'This is the tip of a real dinosaur\'s tail, feathers and all. It belonged to a young dinosaur about the size of a sparrow. Its feathers were chestnut brown on top and white underneath.',
        real: 'The real one was found in Myanmar. It is about 99 million years old.',
      },
      {
        art: 'find-spider-web.webp',
        name: "A spider's web",
        text: 'A spider spun this web, and it still holds what it caught: a fly, a mite, a beetle and a wasp. It is one of the oldest spider webs ever found.',
        real: 'The real one was found in Spain. It is about 110 million years old.',
      },
      {
        art: 'find-baby-bird.webp',
        name: 'A baby bird',
        text: 'This chick had only just hatched when it was caught in sticky tree resin, which hardened into amber. It already had flying feathers on its wings. It was a kind of bird with teeth, which lived beside the dinosaurs and is gone now.',
        real: 'The real one was found in Myanmar. It is about 99 million years old.',
      },
    ],
  },
  {
    level: 2,
    place: 'Gobi Desert',
    art: 'journal-gobi-page.webp',
    alt: 'Velociraptor, Gobi Desert: the journal page',
    row: { top: 83.2, height: 14.2 },
    finds: [
      {
        art: 'find-gobi-first-eggs.webp',
        name: 'The first dinosaur eggs',
        text: 'In 1923, explorers digging at the Flaming Cliffs found a nest of long, narrow eggs. They were the first dinosaur eggs anybody knew for what they were. Until then, nobody was sure that dinosaurs laid eggs at all.',
        real: 'The real ones were found in Mongolia. They are about 75 million years old.',
      },
      {
        art: 'find-gobi-brooding-parent.webp',
        name: 'A parent on its nest',
        text: 'This dinosaur was found sitting on its eggs, with its arms spread round them the way a bird covers its nest. People used to think its family stole eggs. They were looking after their own.',
        real: 'The real one was found in Mongolia in 1993. Scientists call it Big Mama.',
      },
      {
        art: 'find-gobi-baby-nest.webp',
        name: 'A nest full of babies',
        text: 'Fifteen baby Protoceratops, all huddled in one nest. They were less than a year old. A sandstorm most likely buried them together.',
        real: 'The real nest was found in Mongolia. It is about 75 million years old.',
      },
    ],
  },
];

export interface JournalHooks {
  bell(kind: 'tap' | 'go' | 'back', up?: number): void;
}

export interface Journal {
  /** Open the journal over whatever is showing, at a level's page (or the newest one earned). Closing it goes back there. */
  open(level?: number): void;
}

export function makeJournal(parent: HTMLElement, hooks: JournalHooks): Journal {
  const root = document.createElement('div');
  root.className = 'journal-screen gone';
  root.innerHTML = `
    <img class="j-under" src="${art('results-page.webp')}" alt="">
    <div class="j-scroll">
      <div class="j-page">
        <img class="j-art" alt="">
        <button class="j-back" aria-label="Back"></button>
        <div class="j-finds">
          <span class="j-label"></span>
          <div class="j-slots">
            ${[0, 1, 2].map((i) => `<button class="j-find" data-i="${i}"><img alt=""><i>?</i></button>`).join('')}
          </div>
        </div>
      </div>
      <div class="j-locked">
        <img class="j-art" src="${art('results-page.webp')}" alt="">
        <div class="j-locked-text">
          <h1>Field Journal</h1>
          <p></p>
          <button class="f-chip j-leave"><span>Back</span></button>
        </div>
      </div>
      <div class="j-tabs">${PAGES.map((p) => `<button class="j-tab" data-level="${p.level}"><b>${p.level}</b><span>${p.place}</span></button>`).join('')}</div>
    </div>
    <div class="j-card" hidden>
      <div class="j-paper">
        <img alt="">
        <h2></h2>
        <p class="j-text"></p>
        <p class="j-real"></p>
        <button class="f-chip j-close"><span>Back</span></button>
      </div>
    </div>`;
  parent.appendChild(root);

  const q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const press = (el: HTMLElement, fn: () => void) => {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      fn();
    });
  };
  const card = q('.j-card');
  const slots = [...root.querySelectorAll<HTMLElement>('.j-find')];
  const tabs = [...root.querySelectorAll<HTMLElement>('.j-tab')];
  let page = PAGES[0];
  const close = () => {
    hooks.bell('back');
    root.classList.add('gone');
    card.hidden = true;
  };
  press(q('.j-back'), close);
  press(q('.j-leave'), close);
  press(q('.j-close'), () => {
    hooks.bell('back');
    card.hidden = true;
  });
  // a tap on the dimmed page behind a card puts the card away too
  press(card, () => (card.hidden = true));
  q('.j-paper').addEventListener('pointerdown', (e) => e.stopPropagation());
  slots.forEach((slot, i) =>
    press(slot, () => {
      if (slot.classList.contains('missing')) {
        // not found yet: a shake of the head
        hooks.bell('back');
        slot.classList.remove('no');
        void slot.offsetWidth;
        slot.classList.add('no');
        return;
      }
      hooks.bell('tap', i);
      const find = page.finds[i];
      (card.querySelector('img') as HTMLImageElement).src = art(find.art);
      card.querySelector('h2')!.textContent = find.name;
      card.querySelector('.j-text')!.textContent = find.text;
      card.querySelector('.j-real')!.textContent = find.real;
      card.hidden = false;
    }),
  );

  /** Turn to a level's page: the painting if it has been earned, a blank page that says how if not. */
  function turn(level: number) {
    page = PAGES.find((p) => p.level === level) ?? PAGES[0];
    const earned = progress.page(page.level);
    q('.j-page').hidden = !earned;
    q('.j-locked').hidden = earned;
    if (earned) {
      const picture = q<HTMLImageElement>('.j-page .j-art');
      picture.src = art(page.art);
      picture.alt = page.alt;
      const row = q('.j-finds');
      row.style.top = `${page.row.top}%`;
      row.style.height = `${page.row.height}%`;
      const found = progress.finds(page.level);
      slots.forEach((slot, i) => {
        slot.classList.toggle('missing', !found[i]);
        slot.classList.remove('no');
        slot.setAttribute('aria-label', found[i] ? page.finds[i].name : 'Not found yet');
        (slot.querySelector('img') as HTMLImageElement).src = art(page.finds[i].art);
      });
      const count = found.filter(Boolean).length;
      q('.j-label').textContent = count === 3 ? 'Hidden finds: all three!' : `Hidden finds: ${count} of 3`;
    } else {
      q('.j-locked-text p').textContent = progress.open(page.level)
        ? `Finish ${page.place} and its page goes in here.`
        : `${page.place} comes after ${PAGES[page.level - 2].place}.`;
    }
    tabs.forEach((tab) => tab.classList.toggle('on', Number(tab.dataset.level) === page.level));
    card.hidden = true;
    q('.j-scroll').scrollTop = 0;
  }
  tabs.forEach((tab) =>
    press(tab, () => {
      const level = Number(tab.dataset.level);
      if (level === page.level) return;
      hooks.bell('tap', level - 1);
      turn(level);
    }),
  );

  return {
    open(level) {
      // (with no page asked for: the newest one that has been earned)
      const earned = PAGES.filter((p) => progress.page(p.level)).map((p) => p.level);
      turn(level ?? earned[earned.length - 1] ?? 1);
      root.classList.remove('gone');
    },
  };
}
