// Checked by `npm run check` and never run: every @ts-expect-error has to be an error, and nothing else may be one.
import { hitList } from '../../src/hit-list.ts';
import type { ChartModule, HitList, Hold, Layer } from '../../src/index.ts';

const hold: Hold = { move() {}, release: ({ edge }) => void edge.valueOf(), cancel: (reason) => void reason.trim() };
export const line: Layer = {
  draw() {},
  hit: (at, frame) => ({
    distance: Math.abs(frame.y(100) - at.y),
    cursor: undefined,
    press() {},
    drag: ({ value }) => (value.toFixed(), hold),
    menu: ({ value }) => value > 0,
  }),
};
export const plainHit: Layer = { draw() {}, hit: ({ touch, reach }) => (touch ? null : { distance: reach }) };
export const full: Layer = {
  draw() {},
  hit: (at, frame) => [
    {
      ...{ distance: 0, cursor: 'grab', title: 'Stop 100', icon: 'M4 12h16' },
      ...{
        selected: at.shift || at.ctrl || at.alt,
        covers: false,
        inside: false,
        guarded: at.index === frame.index(at.x) ? hitList : undefined,
      },
      press() {},
      drag: () => hold,
      menu: () => true,
    },
    { distance: 1 },
  ],
};
// @ts-expect-error a point cannot be changed
export const otherBar: Layer = { draw() {}, hit: (at) => ((at.index = 1), null) };
// @ts-expect-error a drag gives what is held
export const noHold: Layer = { draw() {}, hit: () => ({ distance: 0, drag() {} }) };
// @ts-expect-error a menu says whether it has taken the gesture
export const noAnswer: Layer = { draw() {}, hit: () => ({ distance: 0, menu() {} }) };
// @ts-expect-error how far it is decides who is hit
export const noDistance: Layer = { draw() {}, hit: () => ({ press() {} }) };
// @ts-expect-error every drag can be cancelled
export const noCancel: Hold = { move() {}, release() {} };
// @ts-expect-error the point is the one of the chart
export const moves: Hold = { ...hold, move: (at) => void (at.y = 1) };

// --- what is selected, and keys
export const selects: ChartModule = {
  name: 'selects',
  attach({ addKeys, takeSelection }) {
    const giveBack: () => void = takeSelection(() => {});
    giveBack();
    const remove: () => void = addKeys(({ key, repeat }) => key === 'Delete' && !repeat);
    remove();
    // @ts-expect-error it says whether the key was for it
    addKeys(() => {});
    // @ts-expect-error a promise is no answer
    addKeys(async () => true);
  },
};

// --- the list that something guarded brings
// @ts-expect-error nobody could ask which one is meant
export const noList: Layer = { draw() {}, hit: () => ({ distance: 0, guarded: true }) };
export const own: HitList = {
  open: ({ hits, at, text, pick, closed }) => ({
    element: Object.assign(document.createElement('div'), {
      title: `${text('Which one?')} ${hits[0]?.title}`,
      onclick: () => (closed(true), pick(0)),
    }),
    place: ({ width }) => ({ x: Math.min(at.x, width - 100), y: at.y }),
    refresh() {},
    close: () => closed(false),
  }),
};
export const never: HitList = { open: () => null };
