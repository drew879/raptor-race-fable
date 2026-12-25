// The loading screen: one of a level's hidden finds, dim, filling from the bottom in its own blue and
// glowing as it fills. The game's first load shows one of Jehol Forest's; level 2 shows one of the Gobi's.
//
// The glow is a picture of its own (glow-*.webp, made by art/make-web.sh), not a CSS shadow: Drew's
// iPhone cut the shadow off in a rectangle at the edge of the find's picture.

const art = (name: string) => `${import.meta.env.BASE_URL}art/${name}.webp`;

const FINDS = {
  forest: ['feathered-tail', 'baby-bird', 'spider-web'],
  desert: ['gobi-first-eggs', 'gobi-brooding-parent', 'gobi-baby-nest'],
};
type Place = keyof typeof FINDS;

/** How long the last of the find takes to fill, in milliseconds. */
const TOPPING = 450;

export interface Loader {
  readonly el: HTMLElement;
  /** It is loaded: fill the find to the top. Done when it is full. */
  top(): Promise<void>;
  /** Fade away and be gone. */
  leave(): Promise<void>;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Fetch a place's pictures ahead, so its loader has something to show the moment it is asked for. */
export function fetchLoader(place: Place) {
  for (const name of FINDS[place]) for (const kind of ['find', 'glow']) new Image().src = art(`${kind}-${name}`);
}

export function makeLoader(place: Place, words = ''): Loader {
  const el = document.createElement('div');
  el.className = `f-loading ${place}`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', words || 'Loading');
  const name = FINDS[place][Math.floor(Math.random() * FINDS[place].length)];
  el.innerHTML = `
    <div class="f-filling">
      <img class="glow" src="${art(`glow-${name}`)}" alt="">
      <img class="empty" src="${art(`find-${name}`)}" alt="">
      <img class="full" src="${art(`find-${name}`)}" alt="">
    </div>
    ${words ? `<p>${words}</p>` : ''}`;
  const filling = el.querySelector('.f-filling') as HTMLElement;

  // Nobody can say how long loading will take, so the find fills quickly at first and ever more
  // slowly, and only reaches the top when the loading is done.
  const began = performance.now();
  let level = 0;
  let topped = 0; // when the last of it began to fill
  let from = 0;
  let gone = false;
  const draw = () => {
    if (gone) return;
    const now = performance.now();
    if (topped) {
      const t = Math.min(1, (now - topped) / TOPPING);
      level = from + (1 - from) * (1 - (1 - t) ** 3);
    } else level = 0.9 * (1 - Math.exp(-(now - began) / 1800));
    filling.style.setProperty('--fill', level.toFixed(4));
    if (level < 1) requestAnimationFrame(draw);
  };
  draw();

  return {
    el,
    async top() {
      from = level;
      topped = performance.now();
      await wait(TOPPING + 70);
    },
    async leave() {
      el.classList.add('gone');
      await wait(450);
      gone = true;
      el.remove();
    },
  };
}
