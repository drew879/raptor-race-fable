// A video clip played over the game in place of a scene the engine would animate (docs/cutscenes.md).
// The file is fetched whole before it is needed and played from memory, so it starts at once and never waits on the network.
// It has no sound of its own: the game's sounds play over it, timed from `time`.

export interface Clip {
  /** True once the whole file is in memory and its first frame can be drawn. */
  readonly ready: boolean;
  /** Seconds into the clip. */
  readonly time: number;
  /** Cut to it over the game and play it through. True when it has ended (it holds its last frame), false if it could not play. */
  play(): Promise<boolean>;
  /** Take it away. */
  hide(): void;
}

/** It comes in on a cut (a new angle reads as a cut; a near match reads as a mistake) and goes out on a fade of this many seconds. */
const FADE = 0.35;

export function makeClip(parent: HTMLElement, url: string): Clip {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  // (the iPhone reads these as attributes)
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.preload = 'auto';
  // over the game and its buttons, under the results, the journal and the home screen
  Object.assign(video.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    zIndex: '30',
    opacity: '0',
    pointerEvents: 'none',
  });
  parent.appendChild(video);

  let ready = false;
  let playing = false;
  void (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      video.addEventListener('loadeddata', () => (ready = true), { once: true });
      video.src = URL.createObjectURL(await res.blob());
      video.load();
    } catch {
      // no clip: the game plays the scene itself
    }
  })();

  // the phone stops a video when the game is put away: carry on when it comes back
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && playing && video.paused && !video.ended) void video.play().catch(() => {});
  });

  return {
    get ready() {
      return ready;
    },
    get time() {
      return video.currentTime;
    },
    async play() {
      if (!ready) return false;
      try {
        video.currentTime = 0;
        await video.play();
      } catch {
        return false;
      }
      playing = true;
      video.style.transition = 'none';
      video.style.opacity = '1';
      return new Promise<boolean>((done) => {
        video.addEventListener(
          'ended',
          () => {
            playing = false;
            done(true);
          },
          { once: true },
        );
      });
    },
    hide() {
      playing = false;
      video.style.transition = `opacity ${FADE}s ease`;
      video.style.opacity = '0';
      video.pause();
    },
  };
}
