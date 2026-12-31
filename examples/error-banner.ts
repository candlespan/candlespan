import type { ChartError } from '../src/index.ts';

/** `box` has an element for the text and a button. `onDismiss` puts the focus somewhere: the button is gone then. */
export function createErrorBanner(box: HTMLElement, onDismiss: () => void) {
  const line = box.querySelector('span')!;
  /** By their texts, because four charts report the same. The newest is last, and the one on the page. */
  const errors = new Map<string, ChartError>();

  const update = () => {
    const text = [...errors.keys()].at(-1);
    box.hidden = !text;
    // Written again, a screen reader would say it again. Texts may quote the network or the input: textContent only.
    if (text && text !== line.textContent) {
      line.textContent = text;
    }
  };
  /** Drops the errors that are over, by default all. */
  const clear = (isOver: (error: ChartError) => boolean = () => true) => {
    for (const [text, error] of errors) {
      if (isOver(error)) {
        errors.delete(text);
      }
    }
    update();
  };

  box.querySelector('button')!.addEventListener('click', () => {
    clear();
    onDismiss();
  });
  return {
    show(error: ChartError) {
      console.warn(error);
      const text = `${error.code}: ${error.message}`;
      errors.delete(text);
      errors.set(text, error);
      update();
    },
    clear,
  };
}
