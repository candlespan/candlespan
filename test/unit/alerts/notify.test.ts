import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { notifyOn, type News } from '../../../src/alerts/notify.ts';
import { translate } from '../../../src/text.ts';
import { fakeBrowser } from '../../helpers/alerts-chart.ts';
import type { DomElement } from '../../helpers/fake-dom.ts';
import { settle } from '../../helpers/some-alerts.ts';

/** Each sound that was played, and how the browser answers the wish to play one. */
let tones: string[];
let play: () => Promise<void>;
/** Each notification of the browser, and those that were closed. */
let shown: { title: string; body: string; tag: string }[];
let closed: string[];
let permission: () => Promise<string>;

beforeEach(() => {
  fakeBrowser();
  [tones, shown, closed] = [[], [], []];
  play = async () => {};
  permission = async () => 'granted';
  vi.stubGlobal(
    'AudioContext',
    class {
      currentTime = 5;
      destination = 'speaker';
      resume = () => play();
      close = async () => {};
      createGain = () => ({
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect: (to: string) => void tones.push(to),
      });
      createOscillator = () => {
        const times: number[] = [];
        return {
          frequency: {},
          connect: (next: unknown) => next,
          start: (time: number) => void times.push(time),
          stop: (time: number) => void tones.push(`${(time - times[0]!).toFixed(2)} s`),
        };
      };
    },
  );
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal(
    'Notification',
    class {
      static requestPermission = () => permission();
      private readonly title: string;
      constructor(title: string, { body, tag }: { body: string; tag: string }) {
        this.title = title;
        shown.push({ title, body, tag });
      }
      close() {
        closed.push(this.title);
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

function setup() {
  const errors: string[] = [];
  const placed: {
    element: DomElement;
    at: (frame: { width: number; legendHeight: number }) => { x: number; y: number };
  }[] = [];
  const [open, changed, focus] = [vi.fn<() => void>(), vi.fn<() => void>(), vi.fn<() => void>()];
  const main = {
    addElement(element: DomElement, at: never) {
      const own = { element, at };
      placed.push(own);
      return () => void placed.splice(placed.indexOf(own), 1);
    },
  };
  const text = (words: string, values: Record<string, never> = {}) => translate(undefined, words, values);
  const notify = notifyOn({
    chart: { main, text, focus, reportError: (error: Error) => errors.push(error.message) } as never,
    open,
    changed,
  });
  const card = placed[0]!.element;
  const buttons = () => (card.isHidden ? [] : card.all('button'));
  return {
    notify,
    open,
    changed,
    focus,
    errors,
    placed,
    card,
    /** What a trader reads on the card, one line for each. */
    get lines() {
      return buttons().flatMap((each, i) => (i % 2 ? [] : [each.textContent]));
    },
    press: (name: string) =>
      buttons()
        .find((each) => each.title === name || each.textContent === name)!
        .fire('click'),
    spoken: () => placed[1]!.element.textContent,
  };
}
const news = (id: string, detail = 'At 1'): News => ({ id, title: `${id} reached 1`, detail });

test('the card has the three newest ones, the last one first, and each alert once', () => {
  const each = setup();
  expect([each.card.isHidden, each.lines]).toEqual([true, []]);
  for (const id of ['A', 'B', 'C']) {
    each.notify.fired(news(id));
  }
  expect(each.lines).toEqual(['C reached 1 At 1', 'B reached 1 At 1', 'A reached 1 At 1']);
  each.notify.fired(news('B', 'At 2'));
  expect(each.lines).toEqual(['B reached 1 At 2', 'C reached 1 At 1', 'A reached 1 At 1']);
  each.notify.fired(news('D'));
  expect(each.lines).toEqual(['D reached 1 At 1', 'B reached 1 At 2', 'C reached 1 At 1']);
  expect([each.spoken(), each.placed[1]!.element.getAttribute('role')]).toEqual(['D reached 1. At 1', 'status']);
});

test('a cross takes one away and gives the focus back to the chart, and a press on the words opens the list', () => {
  const each = setup();
  for (const id of ['A', 'B']) {
    each.notify.fired(news(id));
  }
  each.press('Close: A reached 1');
  expect([each.lines, each.focus.mock.calls.length, each.open.mock.calls.length]).toEqual([['B reached 1 At 1'], 1, 0]);
  each.press('B reached 1 At 1');
  expect([each.lines, each.card.isHidden, each.open.mock.calls.length]).toEqual([[], true, 1]);
});

test('the words have a line around them while the keyboard is there, and none after a press with the mouse', () => {
  const { notify, card } = setup();
  notify.fired(news('A'));
  const [words] = card.all('button');
  words!.fire('focus');
  expect(words!.style.outline).toBeUndefined();
  words!.matches = (selector) => selector === ':focus-visible';
  words!.fire('focus');
  expect(words!.style.outline).toContain('solid');
  words!.fire('blur');
  expect(words!.style.outline).toBe('none');
});

test('the card stands in the upper right corner below the legend, and a press on it is none on the chart', () => {
  const { placed, card } = setup();
  expect([600, 10].map((width) => placed[0]!.at({ width, legendHeight: 40 }))).toEqual([
    { x: 588, y: 48 },
    { x: 8, y: 48 },
  ]);
  const chart = (document as unknown as { createElement(tag: string): DomElement }).createElement('div');
  chart.append(card);
  const heard = vi.fn<() => void>();
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'click']) {
    chart.addEventListener(type, heard);
    card.fire(type);
  }
  expect(heard).not.toHaveBeenCalled();
});

test('the sound is heard when it is turned on and with each alert, until it is turned off', async () => {
  const { notify, errors } = setup();
  notify.fired(news('A'));
  expect([notify.sound, notify.browser, tones, errors]).toEqual([false, false, [], []]);
  notify.setSound(true);
  await settle();
  const one = ['speaker', '0.35 s'];
  expect([notify.sound, tones]).toEqual([true, one]);
  notify.fired(news('B'));
  expect(tones).toEqual([...one, ...one]);
  notify.setSound(false);
  notify.fired(news('C'));
  expect([notify.sound, tones.length]).toEqual([false, 4]);
});

test('a sound that the browser does not allow turns its switch off again', async () => {
  const { notify, changed } = setup();
  play = () => Promise.reject(new Error('not allowed'));
  notify.setSound(true);
  await settle();
  expect([notify.sound, changed.mock.calls.length]).toEqual([false, 1]);
});

test('what the browser says of a sound that is off by now, or on again, counts for nothing', async () => {
  const { notify, changed } = setup();
  const answers: (() => void)[] = [];
  play = () =>
    new Promise((resolve, reject) =>
      answers.push(answers.length ? () => resolve() : () => reject(new Error('not allowed'))),
    );
  notify.setSound(true);
  notify.setSound(false);
  notify.setSound(true);
  answers[0]!();
  await settle();
  expect([notify.sound, changed.mock.calls.length, tones.length]).toEqual([true, 0, 0]);
  notify.setSound(false);
  answers[1]!();
  await settle();
  expect(tones).toEqual([]);
});

test('a sound that cannot be made is told to the page, and the card is there all the same', async () => {
  const each = setup();
  each.notify.setSound(true);
  await settle();
  vi.stubGlobal('AudioContext', undefined);
  tones.push = () => {
    throw new Error('no device');
  };
  each.notify.fired(news('A'));
  expect([each.errors, each.lines]).toEqual([['alerts: no sound: no device'], ['A reached 1 At 1']]);
});

test('a notification of the browser says the same, and only after a trader has turned it on and the browser has agreed', async () => {
  const { notify, changed } = setup();
  notify.fired(news('A'));
  notify.setBrowser(true);
  expect(notify.browser).toBe(false);
  await settle();
  expect([notify.hasBrowser, notify.browser, changed.mock.calls.length]).toEqual([true, true, 1]);
  notify.fired(news('B'));
  notify.setBrowser(false);
  notify.fired(news('C'));
  expect(shown).toEqual([{ title: 'B reached 1', body: 'At 1', tag: 'B' }]);
});

test('without the consent of the browser the switch stays off', async () => {
  const { notify, changed } = setup();
  permission = async () => 'denied';
  notify.setBrowser(true);
  await settle();
  notify.fired(news('A'));
  expect([notify.browser, changed.mock.calls.length, shown]).toEqual([false, 1, []]);
});

test('of two presses while the browser asks only the last one counts', async () => {
  const { notify } = setup();
  let grant = (_: string) => {};
  permission = () => new Promise((resolve) => (grant = resolve));
  notify.setBrowser(true);
  const first = grant;
  notify.setBrowser(true);
  first('denied');
  grant('granted');
  await settle();
  expect(notify.browser).toBe(true);
});

test('a browser without notifications has no such switch, and is asked for nothing', async () => {
  for (const [name, value] of [
    ['Notification', undefined],
    ['isSecureContext', false],
  ] as const) {
    vi.stubGlobal(name, value);
    const { notify } = setup();
    notify.setBrowser(true);
    await settle();
    expect([notify.hasBrowser, notify.browser]).toEqual([false, false]);
  }
});

test('a browser that refuses a notification after all turns the switch off and says why', async () => {
  const each = setup();
  each.notify.setBrowser(true);
  await settle();
  shown.push = () => {
    throw new Error('only for a service worker');
  };
  each.notify.fired(news('A'));
  expect([each.notify.browser, each.changed.mock.calls.length, each.errors, each.lines.length]).toEqual([
    false,
    2,
    ['alerts: no notification of the browser: only for a service worker'],
    1,
  ]);
});

test('nothing of an account is left for the next person', async () => {
  const each = setup();
  each.notify.setSound(true);
  each.notify.setBrowser(true);
  await settle();
  each.notify.fired(news('A'));
  each.notify.clear();
  await settle();
  expect([each.card.isHidden, each.lines, each.spoken(), closed, each.notify.sound, each.notify.browser]).toEqual([
    true,
    [],
    '',
    ['A reached 1'],
    false,
    false,
  ]);
  each.notify.fired(news('B'));
  each.notify.clear();
  // The first one is closed once.
  expect([each.lines, closed]).toEqual([[], ['A reached 1']]);
});

test('at the end the card, the words for a screen reader and what the browser shows are gone', async () => {
  const { notify, placed } = setup();
  notify.setBrowser(true);
  await settle();
  notify.fired(news('A'));
  notify.leave();
  expect([placed, closed]).toEqual([[], ['A reached 1']]);
});
