import { describe, expect, test } from 'vitest';
import { checkAnswer, type Checked } from '../../../src/indicators/answer.ts';
import { numbers } from '../../helpers/numbers.ts';

const sent = { bars: 3, known: 0, complete: false };
const right = { type: 'values', values: { value: [1, 2, 3] }, warmup: 0 };
const problem = { type: 'problem', problem: { text: 'No trades' }, again: 'bars' };
const withList = (value: unknown) => ({ ...right, values: { value } });

const check = (answer: unknown, changes: Partial<typeof sent> = {}) =>
  checkAnswer(answer, { ...sent, ...changes }, { inputs: {}, plots: { value: { type: 'columns' } } });

function listOf(checked: Checked): number[] {
  if (checked.type !== 'values') {
    throw new Error(`Got ${checked.type}`);
  }
  return [...checked.lists.value!];
}

function thrownBy(run: () => void): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return null;
}

const isNoList =
  'the plot "value" is no list. JSON.stringify makes an object of a Float64Array, so send Array.from(values)';
const isNoNumber = (what: string) =>
  `the plot "value" has ${what} for bar 1, which is neither a finite number nor null`;
const refused: [title: string, answer: unknown, message: string, changes?: Partial<typeof sent>][] = [
  ['nothing', undefined, 'the answer is no object'],
  ['null', null, 'the answer is no object'],
  ['a text', JSON.stringify(right), 'the answer is no object'],
  ['an unknown type', { ...right, type: 'foo' }, 'the answer has the unknown type "foo"'],
  ['no type', {}, 'the answer has the unknown type "undefined"'],
  ['no values', { ...right, values: undefined }, 'no values for the plot "value"'],
  ['a plot without a list', { ...right, values: {} }, 'no values for the plot "value"'],
  ['a plot that is null', withList(null), 'no values for the plot "value"'],
  [
    'a list for a name that is no plot',
    { ...right, values: { valeu: [1, 2, 3] } },
    'values for the unknown plot "valeu"',
  ],
  [
    'a list too many',
    { ...right, values: { value: [1, 2, 3], other: [1, 2, 3] } },
    'values for the unknown plot "other"',
  ],
  ['what JSON makes of a typed array', JSON.parse(JSON.stringify(withList(Float64Array.of(1, 2, 3)))), isNoList],
  ['a text for a list', withList('123'), isNoList],
  ['a list that is too short', withList([1, 2]), 'the plot "value" has 2 values for 3 bars from bar 0 on'],
  ['a list that is too long', withList([1, 2, 3, 4]), 'the plot "value" has 4 values for 3 bars from bar 0 on'],
  [
    'all values in spite of `from`',
    { ...withList([1, 2, 3, 4, 5]), from: 2 },
    'the plot "value" has 5 values for 3 bars from bar 2 on',
    { bars: 5, known: 3 },
  ],
  ['a hole', withList([1, , 3]), isNoNumber('undefined')],
  ['undefined', withList([1, undefined, 3]), isNoNumber('undefined')],
  ['Infinity', withList([1, Infinity, 3]), isNoNumber('Infinity')],
  ['Infinity in a typed array', withList(Float64Array.of(1, -Infinity, 3)), isNoNumber('-Infinity')],
  ['a text for a number', withList([1, '5', 3]), isNoNumber('"5"')],
  ['true', withList([1, true, 3]), isNoNumber('true')],
  ['a bigint', withList([1, 5n, 3]), isNoNumber('5')],
  ['a hole behind `from`', { ...withList([, 3]), from: 1 }, isNoNumber('undefined'), { known: 2 }],
  [
    'a `from` that the page has not',
    { ...right, from: 4 },
    '"from" is 4, and the page has the values of 3 bars',
    { bars: 5, known: 3 },
  ],
  ['a `from` below 0', { ...right, from: -1 }, '"from" is -1, and the page has the values of 0 bars'],
  ['half a `from`', { ...right, from: 0.5 }, '"from" is 0.5, and the page has the values of 3 bars', { known: 3 }],
  ['a `from` that is null', { ...right, from: null }, '"from" is null, and the page has the values of 0 bars'],
  [
    'a `from` that is a text',
    { ...right, from: '2' },
    '"from" is "2", and the page has the values of 3 bars',
    { known: 3 },
  ],
  ['no warmup', { ...right, warmup: undefined }, '"warmup" has to be a number from 0 on, not undefined'],
  ['a warmup below 0', { ...right, warmup: -1 }, '"warmup" has to be a number from 0 on, not -1'],
  ['a warmup that never ends', { ...right, warmup: Infinity }, '"warmup" has to be a number from 0 on, not Infinity'],
  ['a warmup that is a text', { ...right, warmup: '2' }, '"warmup" has to be a number from 0 on, not "2"'],
  ['more that is no more', { type: 'more', bars: 100 }, '"more" asks for 100 bars and got 100', { bars: 100 }],
  ['more without a number', { type: 'more' }, '"more" asks for undefined bars and got 3'],
  ['more with a text', { type: 'more', bars: '200' }, '"more" asks for "200" bars and got 100', { bars: 100 }],
  [
    'more than history has',
    { type: 'more', bars: 200 },
    '"more" asks for 200 bars, and 100 are all there are',
    { bars: 100, complete: true },
  ],
  ['a problem that is a text', { ...problem, problem: 'No trades' }, '"problem" needs a text'],
  ['a problem without a text', { ...problem, problem: {} }, '"problem" needs a text'],
  ['a problem with an empty text', { ...problem, problem: { text: '' } }, '"problem" needs a text'],
  [
    'a problem with an object in its text',
    { ...problem, problem: { text: 'No {x}', values: { x: {} } } },
    '"problem" needs a text',
  ],
  [
    'a problem whose values are a text',
    { ...problem, problem: { text: 'No {0}', values: 'x' } },
    '"problem" needs a text',
  ],
  ['a note without a text', { ...right, note: { values: {} } }, '"note" needs a text'],
  ['a note that is null', { ...right, note: null }, '"note" needs a text'],
  ['an unknown again', { ...problem, again: 'never' }, '"again" is "never"'],
  ['no again', { ...problem, again: undefined }, '"again" is "undefined"'],
];
describe('refused', () => {
  test.each(refused)('%s', (_, answer, message, changes) => {
    expect(thrownBy(() => check(answer, changes))).toEqual(new RangeError(message));
  });

  test('an answer that throws by itself', () => {
    const throwing = {
      get type() {
        throw 5;
      },
    };
    expect(thrownBy(() => check(throwing))).toEqual(new TypeError('the answer cannot be read', { cause: 5 }));
    const nothing = {
      ...right,
      get warmup() {
        throw undefined;
      },
    };
    expect(thrownBy(() => check(nothing))).toEqual(new TypeError('the answer cannot be read', { cause: undefined }));
  });
});

describe('taken', () => {
  test('null and NaN are no value, 0 is one', () => {
    expect(listOf(check(withList([null, NaN, 0])))).toEqual([NaN, NaN, 0]);
  });

  test('arrays and typed arrays, with and without from', () => {
    for (const list of [[7, 8, 9], Float64Array.of(7, 8, 9), Int8Array.of(7, 8, 9)]) {
      const lists = { value: Float64Array.of(7, 8, 9) };
      expect(check(withList(list), { known: 2 })).toEqual({ type: 'values', lists, from: 0, warmup: 0, note: null });
      expect(check({ ...withList(list), from: 2 }, { bars: 5, known: 3 })).toEqual({
        type: 'values',
        lists,
        from: 2,
        warmup: 0,
        note: null,
      });
    }
    expect(listOf(check({ ...withList([]), from: 3 }, { known: 3 }))).toEqual([]);
  });

  test('each plot has its own list, whatever their order', () => {
    const answer = { ...right, values: { low: [4, 5, 6], high: [7, 8, 9] } };
    expect(
      checkAnswer(answer, sent, { inputs: {}, plots: { high: { type: 'columns' }, low: { type: 'columns' } } }),
    ).toMatchObject({ lists: { high: Float64Array.of(7, 8, 9), low: Float64Array.of(4, 5, 6) } });
  });

  test('a color per bar, as its place among the color inputs', () => {
    const color = { type: 'color', label: 'Color', default: '#000000' } as const;
    const study = {
      inputs: { up: color, length: { type: 'integer', label: 'Length', default: 1 }, down: color },
      plots: { value: { type: 'columns' } },
    } as const;
    const answer = (colors: unknown) => ({ ...right, values: { value: { values: [7, null, 9], colors } } });
    const { lists } = checkAnswer(answer([null, 'down', 'up']), sent, study) as Extract<Checked, { type: 'values' }>;
    expect(Object.values(lists)).toEqual([Float64Array.of(7, NaN, 9), Float64Array.of(NaN, 1, 0)]);
    for (const [colors, message] of [
      ['up', 'has colors that are no list'],
      [['up'], 'has 1 colors for 3 values'],
      [[null, 'length', null], 'has the color "length" for bar 1, and no color input has this name'],
    ]) {
      expect(thrownBy(() => checkAnswer(answer(colors), sent, study))).toEqual(
        new RangeError(`the plot "value" ${message as string}`),
      );
    }
  });

  test('a warmup is rounded up', () => {
    expect(check({ ...right, warmup: 1.2 })).toMatchObject({ warmup: 2 });
  });

  test('more, and problems', () => {
    expect(check({ type: 'more', bars: 4 })).toEqual({ type: 'more', bars: 4 });
    for (const again of ['bars', 'change', 'press']) {
      expect(check({ ...problem, again })).toEqual({ ...problem, again });
    }
  });

  test('what the study does with its answer later changes nothing', () => {
    const list = Float64Array.of(1, 2, 3);
    const values: Record<string, string | number> = { n: 5 };
    const checked = check({ ...withList(list), note: { text: 'Without {n} trades', values } });
    list.fill(0);
    values.n = 6;
    expect(listOf(checked)).toEqual([1, 2, 3]);
    expect(checked).toMatchObject({ note: { text: 'Without {n} trades', values: { n: 5 } } });
  });

  test('everything is read once', () => {
    const reads: string[] = [];
    const watched = <T extends object>(part: T, name: string): T =>
      new Proxy(part, {
        get(target, key) {
          reads.push(`${name}.${String(key)}`);
          return Reflect.get(target, key);
        },
      });
    const values = watched({ value: watched([1, 2, 3], 'value') }, 'values');
    const note = watched({ text: '{n}', values: watched({ n: 5 }, 'texts') }, 'note');
    check(watched({ ...right, values, note }, 'answer'));
    check(watched({ ...problem, problem: note }, 'problem'));
    check(watched({ type: 'more', bars: 4 }, 'more'));
    const again = ['note.text', 'note.values', 'texts.n']; // for the note and for the problem
    expect(reads.filter((read, i) => reads.indexOf(read) < i)).toEqual(again);
    expect(reads).toContain('value.2');
  });
});

const refuse = () => {
  throw new Error('not for you');
};
const throwing = new Proxy({}, { get: refuse, ownKeys: refuse });
const replacements = [{}, [], '', NaN, -1, 1e9, () => 1, throwing];
/** `allowed`: the replacements that leave a right answer. */
const parts: [path: string[], allowed: unknown[]][] = [
  [['values', 'type'], []],
  [['values', 'values'], []],
  [['values', 'values', 'value'], []],
  [
    ['values', 'values', 'value', '0'],
    [NaN, -1, 1e9],
  ],
  [['values', 'from'], []],
  [['values', 'warmup'], [1e9]],
  [['values', 'note'], []],
  [['values', 'note', 'text'], []],
  [
    ['values', 'note', 'values'],
    [replacements[0], replacements[1]],
  ],
  [
    ['values', 'note', 'values', 'n'],
    ['', NaN, -1, 1e9],
  ],
  [['more', 'bars'], [1e9]],
  [['problem', 'problem'], []],
  [['problem', 'problem', 'text'], []],
  [['problem', 'again'], []],
];

test('500 broken answers: what the table allows gives its values, every other one throws a TypeError or a RangeError, and none hangs', () => {
  let taken = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const pick = numbers(seed);
    const from = pick(0, 1) ? pick(0, 5) : undefined;
    const list = Array.from({ length: pick(1, 5) }, () => pick(-9, 9));
    const bars = (from ?? 0) + list.length;
    const note = { text: 'Without {n} trades', values: { n: 5 } };
    const answers = {
      values: { type: 'values', values: { value: list }, from, warmup: pick(0, 9), note },
      more: { type: 'more', bars: bars + 1 },
      problem: { type: 'problem', problem: note, again: 'press' },
    };
    // Each replacement comes to each part.
    const [path, allowed] = parts[seed % parts.length]!;
    const replacement = replacements[Math.floor(seed / parts.length) % replacements.length];
    const owner = path.slice(0, -1).reduce((part: any, name) => part[name], answers);
    owner[path.at(-1)!] = replacement;

    const at = `seed ${seed}, ${path.join('.')}`;
    const run = () => check(answers[path[0] as keyof typeof answers], { bars, known: pick(from ?? 0, bars) });
    if (!allowed.includes(replacement)) {
      const error = thrownBy(run);
      expect(error instanceof TypeError || error instanceof RangeError, at).toBe(true);
      continue;
    }
    taken++;
    const expected =
      path[0] === 'more'
        ? answers.more
        : {
            type: 'values',
            lists: { value: Float64Array.from(list) },
            from: from ?? 0,
            warmup: answers.values.warmup,
            note: { ...note, values: { ...note.values } },
          };
    expect(run(), at).toEqual(expected);
  }
  expect(taken).toBeGreaterThan(40);
});
