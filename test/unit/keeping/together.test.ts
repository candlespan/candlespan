import { expect, test } from 'vitest';
import { sameJson } from '../../../src/json.ts';
import { isKeyed } from '../../../src/keyed.ts';
import { together } from '../../../src/keeping/together.ts';
import { numbers } from '../../helpers/numbers.ts';
import { randomJunk, randomText } from '../../helpers/random-saved.ts';

const list = (...active: object[]) => ({ layout: { indicators: { active } } });
const macd = (fast: number, slow: number, signal: number) => ({
  key: 'k1',
  id: 'macd',
  inputs: { fast, slow, signal },
});
const volume = (settings: object) => ({ layout: { volume: settings } });
/** Entries that are nothing but a key. */
const keys = (text: string) =>
  list(
    ...text
      .split(' ')
      .filter(Boolean)
      .map((key) => ({ key })),
  );

test('a phone and a desk change one MACD: the numbers of mine', () => {
  expect(together(list(macd(12, 26, 9)), list(macd(40, 26, 9)), list(macd(24, 52, 18)))).toEqual(list(macd(40, 26, 9)));
});

test('a drawing: the color of one tab and the width of the other. Its inputs do not depend on each other', () => {
  const line = (inputs: object) => ({
    person: {
      drawings: { all: [{ key: 'k1', symbol: 'ACME', tool: 'trend-line', points: [{ time: 1, price: 2 }], inputs }] },
    },
  });
  const before = line({ color: 'red', width: 2 });
  expect(together(before, line({ color: 'blue', width: 2 }), line({ color: 'red', width: 5 }))).toEqual(
    line({ color: 'blue', width: 5 }),
  );
  // The points are one value, or a line could stand where nobody has put it.
  const moved = (...prices: number[]) => ({
    person: { drawings: { all: [{ key: 'k1', symbol: 'ACME', points: prices.map((price) => ({ price })) }] } },
  });
  expect(together(moved(1, 2), moved(5, 2), moved(1, 6))).toEqual(moved(5, 2));
});

test('hidden here, other inputs there: both', () => {
  const hidden = { ...macd(12, 26, 9), hidden: true };
  expect(together(list(macd(12, 26, 9)), list(hidden), list(macd(24, 52, 18)))).toEqual(
    list({ ...macd(24, 52, 18), hidden: true }),
  );
});

test.each<[name: string, before: object, mine: object, theirs: object, answer: object]>([
  [
    'two settings of one module',
    {},
    volume({ height: 0.4 }),
    volume({ opacity: 1 }),
    volume({ height: 0.4, opacity: 1 }),
  ],
  [
    'set back there, another one changed here: it stays away',
    volume({ height: 0.4 }),
    volume({ height: 0.4, opacity: 1 }),
    {},
    volume({ opacity: 1 }),
  ],
  ['set back here: gone, also if theirs still has it', volume({ height: 0.4 }), {}, volume({ height: 0.4 }), {}],
  ['removed here, not touched there: gone', keys('a b'), keys('a'), keys('a b'), keys('a')],
  [
    'removed here, not touched there, where another one is new: gone',
    keys('a b'),
    keys('a'),
    keys('a b c'),
    keys('a c'),
  ],
  ['removed there, not touched here: gone', keys('a b'), keys('a b'), keys('a'), keys('a')],
  [
    'removed here, changed there: it stays with the change',
    list(macd(12, 26, 9)),
    list(),
    list(macd(1, 2, 3)),
    list(macd(1, 2, 3)),
  ],
  [
    'removed there, changed here: it stays with the change',
    list(macd(12, 26, 9)),
    list(macd(1, 2, 3)),
    list(),
    list(macd(1, 2, 3)),
  ],
  ['removed on both sides: gone', keys('a b'), keys('a'), keys('a'), keys('a')],
  ['all removed here: [] is stored', keys('a'), list(), keys('a'), list()],
  ['the list set back here, and changed there: the one of the page', keys('a'), {}, keys('a b'), {}],
  [
    'an entry with a field that nobody knows is removed too',
    list({ key: 'x', id: 'new', q: 1 }),
    list(),
    list({ key: 'x', id: 'new', q: 1 }),
    list(),
  ],
  [
    'the same entry was added on both sides: once',
    list(),
    list(macd(1, 2, 3)),
    list(macd(1, 2, 3)),
    list(macd(1, 2, 3)),
  ],
  ['before without the list: nothing is taken for removed', {}, keys('a b'), keys('a c'), keys('a c b')],
  [
    'before with the list of the page: what one side removed stays away',
    keys('a b'),
    keys('a b c'),
    keys('a'),
    keys('a c'),
  ],
  ['nobody has moved: theirs, then what is new here', keys('a b'), keys('a b x'), keys('a b y'), keys('a b y x')],
  ['moved here, new there', keys('a b c'), keys('c a b'), keys('a b c d'), keys('c a b d')],
  ['moved there, new here', keys('a b c'), keys('a b c d'), keys('c a b'), keys('c a b d')],
  ['moved on both sides: mine', keys('a b c'), keys('b a c'), keys('c b a'), keys('b a c')],
  [
    'two entries with one key: the list is one value',
    list(),
    list({ key: 'a', n: 1 }, { key: 'a', n: 2 }),
    keys('b'),
    list({ key: 'a', n: 1 }, { key: 'a', n: 2 }),
  ],
  ['a key that is no text: the list is one value', list(), list({ key: 1 }), keys('b'), list({ key: 1 })],
  [
    'a removal that is taken back here, something else changed there: at its place',
    keys('a c'),
    keys('a b c'),
    list({ key: 'a', n: 1 }, { key: 'c' }),
    list({ key: 'a', n: 1 }, { key: 'b' }, { key: 'c' }),
  ],
  ['two that are new before one, on the other side', keys('c'), keys('a b c d'), keys('c x'), keys('a b c x d')],
  [
    'stored without keys, removed here and new there',
    list({ id: 'sma' }, { id: 'rsi' }),
    list({ id: 'sma', key: 'sma~0' }, { id: 'rsi', key: 'rsi~1' }, { id: 'ema', key: 'e' }),
    list({ id: 'rsi', key: 'rsi~1' }),
    list({ id: 'rsi', key: 'rsi~1' }, { id: 'ema', key: 'e' }),
  ],
  [
    'stored without keys, and nobody has changed it here',
    list({ id: 'sma' }),
    list({ id: 'sma' }),
    list({ id: 'sma' }),
    list({ id: 'sma' }),
  ],
  [
    'symbols without keys, one removed here and another one new there',
    list({ symbol: 'A' }, { symbol: 'B' }),
    list({ symbol: 'B', key: 'B~1' }),
    list({ symbol: 'A', key: 'A~0' }, { symbol: 'B', key: 'B~1' }, { symbol: 'C', key: 'c' }),
    list({ symbol: 'B', key: 'B~1' }, { symbol: 'C', key: 'c' }),
  ],
  [
    'one entry without an id: the list is one value',
    list({ id: 'a' }),
    list({ id: 'a' }, { id: 'c' }),
    list({ id: 'b' }, 5 as never),
    list({ id: 'a' }, { id: 'c' }),
  ],
  [
    'a list without keys is one value',
    volume({ levels: [47] }),
    volume({ levels: [47, 48] }),
    volume({ levels: [47, 49] }),
    volume({ levels: [47, 48] }),
  ],
  [
    'moved to another home',
    { layout: { look: { grid: false } } },
    { person: { look: { grid: false } } },
    { layout: { look: { grid: false } } },
    { person: { look: { grid: false } } },
  ],
  ['an unknown part beside the homes', { later: 5 }, { later: 5 }, { later: 6 }, { later: 6 }],
  ['an unknown part that was taken away there', { later: 5 }, { later: 5 }, {}, {}],
  ['an unknown part only there', {}, {}, { later: { a: [1] } }, { later: { a: [1] } }],
  ['a level that is a list here is a value', {}, { layout: [1] }, volume({ height: 1 }), { layout: [1] }],
  [
    'before is a text where mine has an object: mine',
    { layout: '{"ver' },
    volume({ height: 0.4 }),
    {},
    volume({ height: 0.4 }),
  ],
  ['nothing on any side', {}, {}, {}, {}],
])('%s', (_, before, mine, theirs, answer) => {
  expect(together(before, mine, theirs)).toEqual(answer);
});

test('__proto__ and constructor are names', () => {
  const text = '{"layout":{"constructor":{"a":1},"__proto__":{"b":2}}}';
  const answer = together({}, JSON.parse(text) as { layout: object }, { layout: {} });
  expect(JSON.stringify(answer)).toBe(text);
  expect(Object.getPrototypeOf(answer.layout)).toBe(Object.prototype);
});

function deepFrozen<T>(value: T): T {
  if (typeof value === 'object' && value) {
    Object.values(Object.freeze(value)).forEach(deepFrozen);
  }
  return value;
}

test('changes nothing that it was given', () => {
  const given = [{ ...keys('a b'), later: 1 }, keys('b a c'), { ...keys('a d'), later: 2 }].map(deepFrozen);
  expect(together(given[0]!, given[1]!, given[2]!)).toEqual(keys('a c d'));
});

const next = numbers(7);
const texts = Array.from({ length: 20_000 }, () => [randomText(next), randomText(next), randomText(next)] as const);
const failing = (fits: (before: object, mine: object, theirs: object) => boolean) =>
  texts.filter(([before, mine, theirs]) => !fits(before, mine, theirs)).slice(0, 1);

test('only one side has changed: that side', () => {
  expect(
    failing(
      (b, m, t) => sameJson(together(b, b, t), t) && sameJson(together(b, m, b), m) && sameJson(together(b, m, m), m),
    ),
  ).toEqual([]);
});

const activeIn = (text: object) =>
  ((text as Partial<ReturnType<typeof list>>).layout?.indicators?.active ?? []) as { key: string; inputs: object }[];

test('the inputs of an entry are never a mix', () => {
  expect(
    failing((b, m, t) =>
      activeIn(together(b, m, t)).every(({ key, inputs }) =>
        [...activeIn(m), ...activeIn(t)].some(
          (entry) => entry.key === key && JSON.stringify(entry.inputs) === JSON.stringify(inputs),
        ),
      ),
    ),
  ).toEqual([]);
});

test('once more changes nothing', () => {
  const sorted = (text: object) =>
    JSON.parse(JSON.stringify(text), (_, value: unknown) =>
      isKeyed(value) ? [...value].sort((a, b) => (a.key < b.key ? -1 : 1)) : value,
    ) as object;
  expect(
    failing((b, m, t) => {
      const once = together(b, m, t);
      return sameJson(sorted(together(b, m, once)), sorted(once));
    }),
  ).toEqual([]);
});

test('whatever is stored, it does not throw, and gives an object', () => {
  const object = () => ({ layout: randomJunk(next) as object, person: { indicators: { active: randomJunk(next) } } });
  for (let i = 0; i < 20_000; i++) {
    expect(typeof together(object(), object(), object())).toBe('object');
  }
});
