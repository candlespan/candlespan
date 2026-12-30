import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ownPress } from '../../../src/controls/press.ts';
import { domGlobals } from '../../helpers/fake-dom.ts';
import { hands, WAYS, type Way } from '../../helpers/hands.ts';

let time = 1000;
beforeEach(() => void vi.spyOn(performance, 'now').mockImplementation(() => time));
afterEach(() => void vi.restoreAllMocks());

/** A button in a page, and what has run on it. `press` reads nothing: it only sends what a browser does. */
function setup(isSafari = false, isMeant: Parameters<typeof ownPress>[1] = () => true) {
  const { document } = domGlobals();
  const button = document.createElement('button');
  document.createElement('div').append(button);
  const heard: string[] = [];
  let now = '';
  const says = ownPress(
    button as unknown as HTMLElement,
    isMeant,
    () => void heard.push(now),
    () => void heard.push('late'),
  );
  const say = (words: string) => says((now = words));
  say('Buy 10');
  const person = hands<null>((_, act) => act(), isSafari);
  const at = (timeStamp = time) => ({ timeStamp });
  return {
    heard,
    say,
    button,
    down: (way: Way, when?: number) => person.down(way, button, null, at(when)),
    up: (way: Way) => person.up(way, at()),
    enter: () => person.enter(button, null, at()),
    speak: () => person.speak(button, null, at()),
  };
}

test.each(WAYS)(
  'the %s on the button runs what it says, and nothing once it says something else, however long it was held',
  (way) => {
    const { heard, say, down, up } = setup();
    down(way);
    up(way);
    down(way);
    say('Buy 500');
    time += 60_000;
    up(way);
    expect(heard.splice(0)).toEqual(['Buy 10', 'late']);
    down(way);
    // The same words again are no change.
    say('Buy 500');
    up(way);
    expect(heard).toEqual(['Buy 500']);
  },
);

test('of several that are down together the first release runs, and the next press after it', () => {
  for (const [first, second] of WAYS.flatMap((first) =>
    WAYS.filter((each) => each !== first).map((second) => [first, second] as const),
  )) {
    const { heard, down, up } = setup();
    down(first);
    down(second);
    up(second);
    up(first);
    down(first);
    up(first);
    expect(heard, `${first}, ${second}`).toEqual(['Buy 10', 'late', 'Buy 10']);
  }
});

test('Enter and a screen reader have no release, and end what is down', () => {
  const { heard, down, up, enter, speak } = setup();
  for (const run of [enter, speak]) {
    down('mouse');
    run();
    up('mouse');
    expect(heard.splice(0)).toEqual(['Buy 10', 'late']);
  }
});

test('a press that the page hears of late belongs to what stood there then', () => {
  const { heard, say, down, up } = setup();
  const then = time;
  time += 80;
  say('Buy 500');
  down('finger', then);
  up('finger');
  expect(heard).toEqual(['late']);
});

test('a tap in Safari ends as a click of the mouse', () => {
  const { heard, say, down, up } = setup(true);
  down('finger');
  up('finger');
  down('finger');
  say('Buy 500');
  up('finger');
  expect(heard).toEqual(['Buy 10', 'late']);
});

test('the release of a press that began elsewhere is none, and neither is Enter that is held', () => {
  const { heard, button } = setup();
  button.fire('click', { detail: 1, pointerType: 'touch', pointerId: 2, timeStamp: time });
  button.fire('keyup', { key: ' ', timeStamp: time });
  button.fire('click', { detail: 0, timeStamp: time });
  expect(heard).toEqual(['late', 'late']);
  expect(button.fire('keydown', { key: 'Enter', repeat: true, timeStamp: time })).toBe(false);
});

test('who decides whether a press is meant hears when it began, and one that is not runs nothing', () => {
  const begun: number[] = [];
  const start = (time += 1000);
  const { heard, down, up, enter, speak } = setup(false, (_, began) => {
    begun.push(began - start);
    return began > start;
  });
  for (const way of WAYS) {
    down(way);
    time += 700;
    up(way);
  }
  enter();
  speak();
  expect(begun).toEqual([0, 700, 1400, 2100, 2800, 2800]);
  expect(heard).toHaveLength(5);
});
