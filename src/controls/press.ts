/** When a press began, in ms of the page, and with which round of its button. */
interface Beginning {
  readonly at: number;
  readonly round: number;
}
/** Of no text that a button has had: the press began before it was there, or elsewhere. */
const ELSEWHERE: Beginning = { at: -Infinity, round: -1 };

/**
 * A press belongs to what stood on its button when it began. `run` hears it as it is released, but not when the button says
 * something else by then, or when another press has run since: a mouse, fingers and keys can all be down together, and nobody
 * has read what the first one has left there for the others. That holds however long it was held, also for one that the page
 * hears of late. A click without a press, as of a screen reader, is one to what stands there now.
 * `isMeant` is asked with the time when the press began, and without a yes nothing runs. `late` hears of a press on something
 * that does not stand there any more. Returns what has to hear, before anybody can press, all that can be read there.
 */
export function ownPress(
  button: HTMLElement,
  isMeant: (event: PointerEvent, began: number) => boolean,
  run: (event: PointerEvent) => void,
  late = () => {},
): (says: string) => void {
  let said: string | undefined;
  /** Another one with every text, and with every press that has run. */
  let round = 0;
  let since = -Infinity; // of the page, in ms
  /** The pointers and the space bar that are not up yet. */
  const down = new Map<number | ' ', Beginning>();
  /** The same of what was released last: its click comes next. */
  let released: Beginning | null = null;
  const beginningOf = ({ timeStamp: at }: Event): Beginning => (at < since ? { ...ELSEWHERE, at } : { at, round });
  const begin = () => {
    round++;
    since = performance.now();
  };
  const release = (what: number | ' ') => {
    released = down.get(what) ?? ELSEWHERE;
    down.delete(what);
  };
  button.addEventListener('pointerdown', (event) => down.set(event.pointerId, beginningOf(event)));
  for (const type of ['pointerup', 'pointercancel'] as const) {
    button.addEventListener(type, ({ pointerId }) => release(pointerId));
  }
  button.addEventListener('keydown', (event) => {
    const { key, repeat } = event;
    // Its click comes with its beginning. Held, it would press again and again, and then what comes next.
    if (key === 'Enter' && repeat) {
      event.preventDefault();
    } else if (key === 'Enter') {
      released = beginningOf(event);
    } else if (key === ' ' && !repeat) {
      down.set(key, beginningOf(event));
    }
  });
  button.addEventListener('keyup', ({ key }) => key === ' ' && release(key));
  button.addEventListener('click', (event) => {
    // Not by the id of its pointer: Safari ends the tap of a finger as a click of the mouse.
    let from = released;
    released = null;
    if (from === null && event.detail > 0) {
      from = down.size
        ? [...down.values()].reduce((one, other) => (other.round < one.round ? other : one))
        : event.pointerType
          ? ELSEWHERE
          : null;
    }
    from ??= beginningOf(event);
    if (from.round !== round) {
      return late();
    }
    if (!isMeant(event, from.at)) {
      return;
    }
    begin();
    run(event);
  });
  return (says) => {
    if (says === said) {
      return;
    }
    said = says;
    begin();
  };
}
