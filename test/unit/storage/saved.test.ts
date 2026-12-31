import { expect, test, vi } from 'vitest';
import type { SavedChart } from '../../../src/module-apis.ts';
import { localSaved } from '../../../src/storage.ts';
import { savedIn } from '../../../src/storage/saved.ts';
import { numbers } from '../../helpers/numbers.ts';
import { randomJunk } from '../../helpers/random-saved.ts';
import { memoryStorage } from '../../helpers/storage/memory-storage.ts';

const LAYOUT = 'candlespan/ann/chart/main';
const PERSON = 'candlespan/ann/person';
const PLACE = 'candlespan/ann/place/main';

const height = (height: number): SavedChart => ({ layout: { volume: { height } } });
const file = (settings: unknown, more?: object) => JSON.stringify({ ...more, version: 1, settings });

/** A browser, and a tab of it for `localSaved`. */
function browser() {
  const local = memoryStorage();
  const tab = (user = 'ann', chart = 'main') => {
    const session = memoryStorage();
    return { session, mine: savedIn(user, chart, { local: () => local, session: () => session }) };
  };
  const texts = () =>
    Object.fromEntries(Array.from({ length: local.length }, (_, i) => [local.key(i)!, local.getItem(local.key(i)!)!]));
  return { local, tab, texts };
}

const closed = () => {
  throw new Error('denied');
};

test('touches nothing before it is asked', () => {
  const open = vi.fn(closed);
  savedIn('ann', 'main', { local: open, session: open });
  expect(open).not.toHaveBeenCalled();
});

test('no text or an empty one for user and chart: a TypeError', () => {
  for (const wrong of ['', undefined, 5]) {
    expect(() => localSaved(wrong as string, 'main')).toThrow(
      new TypeError('The id of the user has to be a text that is not empty'),
    );
    expect(() => localSaved('ann', wrong as string)).toThrow(
      new TypeError('localSaved: "chart" has to be a text that is not empty'),
    );
  }
});

test('nothing stored: saved is {}, last is null, also without a window', () => {
  for (const mine of [browser().tab().mine, localSaved('ann', 'main')]) {
    expect([mine.saved, mine.last]).toEqual([{}, null]);
  }
});

test('both parts under their keys, and only what has changed is written', () => {
  const { local, tab, texts } = browser();
  const { mine } = tab();
  const { save } = mine; // pages hand it on
  const first = { ...height(0.4), person: { look: { grid: false } } };
  save(first, {});
  expect(texts()).toEqual({ [LAYOUT]: file(first.layout), [PERSON]: file(first.person) });
  expect(mine.saved).toEqual(first);
  const write = vi.spyOn(local, 'setItem');
  save({ ...first, person: { look: { grid: true } } }, first);
  expect(write.mock.calls).toEqual([[PERSON, file({ look: { grid: true } })]]);
  save(mine.saved, first);
  expect(write).toHaveBeenCalledTimes(1);
});

test('Default for all: nothing is left of the settings', () => {
  const { tab, texts } = browser();
  const { mine } = tab();
  mine.save(height(0.4), {});
  mine.save({}, height(0.4));
  expect([texts(), mine.saved]).toEqual([{ [LAYOUT]: file({}) }, { layout: {} }]);
});

test('two tabs: what each has changed is there', () => {
  const { tab } = browser();
  const [a, b] = [tab().mine, tab().mine];
  a.save(height(0.4), {});
  b.save({ layout: { volume: { opacity: 1 } } }, {});
  expect(a.saved).toEqual({ layout: { volume: { height: 0.4, opacity: 1 } } });
});

test('users and charts have only their own', () => {
  const { tab } = browser();
  const users = ['u1', 'u10', 'a', 'a/b'];
  users.forEach((user, i) => tab(user).mine.save(height(i), {}));
  expect(users.map((user) => tab(user).mine.saved)).toEqual(users.map((_, i) => height(i)));
  tab('u1', 'second').mine.save({ ...height(9), person: { look: { grid: false } } }, {});
  expect(tab('u1').mine.saved).toEqual({ ...height(0), person: { look: { grid: false } } });
});

test('unknown fields beside the settings stay', () => {
  const { local, tab } = browser();
  local.setItem(LAYOUT, file({ other: { a: 1 } }, { saves: ['x'] }));
  tab().mine.save(height(0.4), {});
  expect(JSON.parse(local.getItem(LAYOUT)!)).toEqual({
    saves: ['x'],
    version: 1,
    settings: { other: { a: 1 }, volume: { height: 0.4 } },
  });
});

test('a newer version: saved hands it on as a text, save throws, and both texts are there to the letter', () => {
  const { local, tab, texts } = browser();
  local.setItem(LAYOUT, '{"version":2,"parts":[]}');
  local.setItem(PERSON, file({ look: { grid: false } }));
  const before = texts();
  const { mine } = tab();
  expect(mine.saved).toEqual({ layout: '{"version":2,"parts":[]}', person: { look: { grid: false } } });
  const reason = new Error('The settings in this browser are of a newer version of this page, and stay as they are');
  expect(() => mine.save({ person: { look: { grid: true } } }, {})).toThrow(reason);
  expect(texts()).toEqual(before);
});

test('a broken text: handed on, a change of the person leaves it, a change of the layout replaces it', () => {
  const { local, tab } = browser();
  local.setItem(LAYOUT, '{"ver');
  const { mine } = tab();
  const start = mine.saved;
  expect(start).toEqual({ layout: '{"ver' });
  const second = { ...start, person: { look: { grid: false } } };
  mine.save(second, start);
  expect(local.getItem(LAYOUT)).toBe('{"ver');
  mine.save({ ...second, ...height(0.4) }, second);
  expect(mine.saved).toEqual({ ...height(0.4), person: { look: { grid: false } } });
});

test('full: save throws with the reason, and with room again the next one has everything, no entry twice', () => {
  const { local, tab } = browser();
  const { mine } = tab();
  mine.save({ person: { look: { grid: true } } }, {});
  local.room = 90; // enough for the person and not for the layout
  const list = { indicators: { active: [{ key: 'a', id: 'sma', inputs: { length: 50 } }] } };
  const now = { layout: list, person: { look: { grid: false } } };
  expect(() => mine.save(now, mine.saved)).toThrow(/^This browser did not store it: ./);
  local.room = Infinity;
  mine.save({ ...now, layout: { ...list, volume: { height: 0.4 } } }, { person: { look: { grid: true } } });
  expect(mine.saved).toEqual({ ...now, layout: { ...list, volume: { height: 0.4 } } });
});

test('only one of the two fits: none is stored, so what is set back before the next one is not there', () => {
  const { local, tab, texts } = browser();
  const { mine } = tab();
  mine.save(height(0.3), {});
  const before = texts();
  local.room = 110;
  const person = { person: { look: { grid: false, prices: false, modules: false } } };
  expect(() => mine.save({ ...height(0.4), ...person }, height(0.3))).toThrow('did not store it');
  expect(texts()).toEqual(before);
  local.room = Infinity;
  mine.save({ ...height(0.3), ...person }, height(0.3));
  expect(mine.saved).toEqual({ ...height(0.3), ...person });
});

test('moved: a tab without room has no old place, and the browser gets the place once it has room', () => {
  const { local, tab } = browser();
  const { mine, session } = tab();
  const a = { symbol: 'A', interval: '1h', barWidth: 8 } as const;
  const b = { ...a, symbol: 'B' };
  mine.moved(a);
  session.room = 0;
  mine.moved(b);
  expect(mine.last).toEqual(b);
  session.room = Infinity;
  local.room = 0;
  mine.moved(a);
  expect([mine.last, tab().mine.last]).toEqual([a, b]);
  local.room = Infinity;
  mine.moved(a);
  expect(tab().mine.last).toEqual(a);
});

test('a storage that throws or is null: saved {}, last null, save throws, moved does not', () => {
  for (const open of [closed, () => null as never]) {
    const mine = savedIn('ann', 'main', { local: open, session: open });
    expect([mine.saved, mine.last]).toEqual([{}, null]);
    expect(() => mine.save(height(1), {})).toThrow(/^This browser did not store it: ./);
    expect(() => mine.moved({ symbol: 'A', interval: '1D', barWidth: 8 })).not.toThrow();
  }
});

test('last: that of this tab, and a new tab gets the last one', () => {
  const { tab } = browser();
  const [a, b] = [tab().mine, tab().mine];
  a.moved({ symbol: 'A', interval: '1h', barWidth: 8 });
  b.moved({ symbol: 'B', interval: '1D', barWidth: 9 });
  expect([a.last, b.last, tab().mine.last]).toEqual([
    { symbol: 'A', interval: '1h', barWidth: 8 },
    { symbol: 'B', interval: '1D', barWidth: 9 },
    { symbol: 'B', interval: '1D', barWidth: 9 },
  ]);
});

test('last: what cannot be used is passed over', () => {
  const good = { symbol: 'A', interval: '1h' };
  for (const wrong of [
    '',
    'null',
    '5',
    '{"sym',
    ...[
      { ...good, symbol: '' },
      { ...good, symbol: 5 },
      { ...good, interval: '1d' },
      { ...good, interval: ['1h'] },
      { symbol: 'A' },
    ].map((each) => JSON.stringify(each)),
  ]) {
    const { local, tab } = browser();
    const { mine, session } = tab();
    session.setItem(PLACE, wrong);
    expect(mine.last).toBeNull();
    local.setItem(PLACE, JSON.stringify(good));
    expect(mine.last).toEqual(good);
  }
  for (const barWidth of ['8', 0, -1, null]) {
    const { local, tab } = browser();
    local.setItem(PLACE, JSON.stringify({ ...good, barWidth }));
    expect(tab().mine.last).toEqual(good);
  }
});

test('moved writes only another place', () => {
  const { local, tab } = browser();
  const { mine } = tab();
  const write = vi.spyOn(local, 'setItem');
  const place = { symbol: 'A', interval: '1h', barWidth: 8 } as const;
  mine.moved(place);
  mine.moved({ ...place, status: 'ready' } as typeof place);
  expect(write.mock.calls).toEqual([[PLACE, JSON.stringify(place)]]);
});

test('20,000 random texts under all keys: saved, last and moved never throw', () => {
  const next = numbers(7);
  for (let i = 0; i < 20_000; i++) {
    const { local, tab } = browser();
    const { mine, session } = tab();
    const junk = () =>
      next(0, 3)
        ? JSON.stringify(next(0, 1) ? randomJunk(next) : { version: next(0, 2), settings: randomJunk(next) })
        : '{"ver';
    for (const key of [LAYOUT, PERSON, PLACE]) {
      local.setItem(key, junk());
    }
    session.setItem(PLACE, junk());
    expect(typeof mine.saved).toBe('object');
    void mine.last;
    mine.moved({ symbol: 'A', interval: '1h', barWidth: 8 });
    expect(mine.last?.symbol).toBe('A');
  }
});
