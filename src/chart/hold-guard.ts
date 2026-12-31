import type { InputGesture } from '../module-types.ts';
import { COVERED } from '../page-life.ts';
import { listen } from './listen.ts';

/** Of everything that is watched in any chart of the page: whether something is pressed or dragged there. */
const watched = new Set<() => boolean>();

/** The key that has ended something can still be down, and its repeats would close a dialog of the page. */
export function endRepeats(): void {
  const stop = listen(
    window,
    {
      keydown(event) {
        if (event.key !== 'Escape' || !event.repeat) {
          return stop();
        }
        event.preventDefault();
        event.stopImmediatePropagation();
      },
    },
    { capture: true },
  );
}

/**
 * Escape, a hidden page and a dialog over the page end what is held. Returns what removes the listeners. `input`: one that
 * was taken, which can wait for a press.
 */
export function watchHold(
  cancel: (reason: 'escape' | 'hidden' | 'covered') => void,
  input?: Pick<InputGesture, 'grabs' | 'leaves'>,
): () => void {
  const isHeld = () => !input || input.grabs();
  watched.add(isHeld);
  const detach = [
    // Before the page, or a dialog around the chart would close with the same key.
    listen(
      window,
      {
        keydown: (event) => {
          if (event.key !== 'Escape') {
            return;
          }
          // What is held goes first: it can be an order in another chart.
          if (!isHeld() && (input!.leaves(event) || [...watched].some((each) => each()))) {
            return;
          }
          event.preventDefault();
          event.stopImmediatePropagation();
          if (event.repeat) {
            return;
          }
          endRepeats();
          cancel('escape');
        },
      },
      { capture: true },
    ),
    listen(document, {
      visibilitychange: () => {
        if (document.visibilityState === 'hidden') {
          cancel('hidden');
        }
      },
    }),
  ];
  const cover = () => cancel('covered');
  addEventListener(COVERED, cover);
  return () => {
    watched.delete(isHeld);
    removeEventListener(COVERED, cover);
    detach.forEach((each) => each());
  };
}
