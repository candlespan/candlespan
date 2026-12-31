import { expect, test } from 'vitest';
import {
  changesOf,
  normal,
  readChoice,
  startingChoice,
  withOptions,
  type PriceScaleLiveOptions,
  type PriceScaleOptions,
} from '../../../src/scales/options.ts';

const ALL = ['logarithmic', 'percent', 'index'] as const;
const LABELS = '"labels" must be "price", "percent" or "index"';
const OFFERED = '"available" can only have "logarithmic", "percent" and "index"';
const WORDS = '"scale" must be "linear" or "logarithmic"';
const DAY = '"since" must be a day like "2026-03-12" from 1900 on, or null';

test('each wrong option throws with its message', () => {
  const wrong: [unknown, ErrorConstructor, string][] = [
    [null, TypeError, 'options must be an object'],
    ['logarithmic', TypeError, 'options must be an object'],
    [{ initial: {} }, TypeError, '"initial" is what a chart starts with, and cannot be updated. Use use()'],
    [{ scale: 'logarithmic' }, TypeError, 'unknown option "scale"'],
    [{ menus: undefined }, TypeError, 'unknown option "menus"'],
    [{ available: 'logarithmic' }, TypeError, '"available" must be a list'],
    [{ available: null }, TypeError, '"available" must be a list'],
    [{ available: ['logarithmic', 'change'] }, RangeError, `${OFFERED}, got "logarithmic, change"`],
    [{ available: [undefined] }, RangeError, `${OFFERED}, got ""`],
    [{ available: ['linear'] }, RangeError, `${OFFERED}, got "linear"`],
    [{ onChange: 'save' }, TypeError, '"onChange" must be a function, got string'],
    [{ controls: 'no' }, TypeError, '"controls" must be a boolean, got string'],
  ];
  const first = withOptions({}, {});
  for (const [options, Type, message] of wrong) {
    expect(() => withOptions(first, options as PriceScaleLiveOptions)).toThrow(new Type(`priceScale: ${message}`));
  }
  // At the start `initial` is none of them, and hides none.
  const start = { initial: {}, scale: 'logarithmic' } as PriceScaleLiveOptions;
  expect(() => withOptions({}, start)).toThrow(new TypeError('priceScale: unknown option "scale"'));
});

test('missing stays, undefined is the default', () => {
  const first = withOptions({}, {});
  expect(first).toEqual({ available: ALL, onChange: undefined, controls: true, place: 'end' });
  const changes = { available: [], onChange() {}, controls: false, place: 'top' as const };
  const changed = withOptions(first, changes);
  expect(changed).toEqual(changes);
  expect(withOptions(changed, {})).toEqual(changes);
  expect(
    withOptions(changed, { available: undefined, onChange: undefined, controls: undefined, place: undefined }),
  ).toEqual(first);
});

test('the list of the page can change later without a word to the chart', () => {
  const available: 'logarithmic'[] = ['logarithmic'];
  const options = withOptions({}, { available });
  available.pop();
  expect(options.available).toEqual(['logarithmic']);
});

test('each wrong choice throws with its message', () => {
  const wrong: [unknown, ErrorConstructor, string][] = [
    [undefined, TypeError, 'a choice must be an object, such as { scale: "logarithmic" }'],
    [null, TypeError, 'a choice must be an object, such as { scale: "logarithmic" }'],
    ['logarithmic', TypeError, 'a choice must be an object, such as { scale: "logarithmic" }'],
    [{ label: 'percent' }, TypeError, 'unknown field "label"'],
    [{ scale: 'logarithmic', label: undefined }, TypeError, 'unknown field "label"'],
    [{ scale: 'log' }, RangeError, `${WORDS}, got "log"`],
    [{ scale: null }, RangeError, `${WORDS}, got "null"`],
    [{ labels: 'change' }, RangeError, `${LABELS}, got "change"`],
    ...(['12.03.2026', '2026-02-30', '0002-03-12', 5] as const).map((since): [unknown, ErrorConstructor, string] => [
      { since },
      RangeError,
      `${DAY}, got "${since}"`,
    ]),
  ];
  for (const [choice, Type, message] of wrong) {
    expect(() => changesOf(choice, ALL)).toThrow(new Type(`priceScale: ${message}`));
  }
  expect(() => changesOf({ scale: 'logarithmic' }, ['percent'])).toThrow(
    new RangeError('priceScale: "logarithmic" is not in "available"'),
  );
  expect(() => changesOf({ labels: 'percent' }, ['logarithmic'])).toThrow(
    new RangeError('priceScale: "percent" is not in "available"'),
  );
});

test('what a choice wants, and nothing if it does not say it', () => {
  const all = { scale: 'logarithmic', labels: 'percent', since: '2026-03-12' };
  for (const choice of [{ scale: 'linear' }, { since: null }, {}, all]) {
    expect(changesOf(choice, ALL)).toEqual(choice);
  }
  expect(Object.keys(changesOf({ scale: undefined, labels: 'price', since: undefined }, ALL))).toEqual(['labels']);
  // The defaults are always on offer, and a day does not depend on it.
  const plain = { scale: 'linear', labels: 'price', since: '2026-03-12' };
  expect(changesOf(plain, [])).toEqual(plain);
});

const NO_CHOICE = 'a choice must be an object, such as { scale: "logarithmic" }';

test('readChoice: as it came, or the reason', () => {
  for (const choice of [
    { scale: 'logarithmic', labels: 'change', x: 1 },
    { scale: 'log', since: null },
    {},
    { x: 1 },
  ]) {
    expect(readChoice(choice)).toBe(choice);
  }
  for (const nothing of [{ scale: 'log' }, { scale: 'log', labels: 'change', x: 1 }]) {
    expect(() => readChoice(nothing)).toThrow(new RangeError(`${WORDS}, got "log"`));
  }
  for (const choice of ['log', [], null, 5, undefined]) {
    expect(() => readChoice(choice)).toThrow(new TypeError(NO_CHOICE));
  }
});

test('normal: the default for what is missing, wrong or not on offer', () => {
  const none = { scale: 'linear', labels: 'price', since: null };
  const all = { scale: 'logarithmic', labels: 'percent', since: '2026-03-12' } as const;
  expect(normal({}, ALL)).toEqual(none);
  expect(normal(all, ALL)).toEqual(all);
  expect(normal(all, [])).toEqual({ ...none, since: '2026-03-12' });
  expect(normal(all, ['percent'])).toEqual({ ...all, scale: 'linear' });
  expect(normal({ ...all, labels: 'index' }, ALL)).toEqual({ ...all, labels: 'index' });
  expect(normal({ ...all, labels: 'index' }, ['logarithmic', 'percent'])).toEqual({ ...all, labels: 'price' });
  expect(normal({ scale: 'log', labels: 'change', since: '2026-02-30' } as never, ALL)).toEqual(none);
});

const start = (initial: unknown, available: PriceScaleLiveOptions['available'] = ALL) =>
  startingChoice(available!, initial as PriceScaleOptions['initial']);

test('the start: a choice as it came, and {} for none', () => {
  for (const choice of [{}, { scale: 'linear' }, { scale: 'logarithmic', labels: 'percent' }]) {
    expect(start(choice)).toEqual({ choice, flaws: [] });
  }
  expect(start(undefined)).toEqual({ choice: {}, flaws: [] });
});

test('the start: what does not fit has a reason', () => {
  const because = (reason: string) => ({
    choice: {},
    flaws: [new Error(`priceScale: "initial" cannot be used: ${reason}`)],
  });
  expect(start({ scale: 'log', since: '2026-03-12', x: 1 })).toEqual({
    choice: { since: '2026-03-12', x: 1 },
    flaws: [new Error(`priceScale: a field of "initial" cannot be used: ${WORDS}, got "log"`)],
  });
  for (const initial of ['logarithmic', 5, () => ({ scale: 'linear' })]) {
    expect(start(initial)).toEqual(because(NO_CHOICE));
  }
  // Such as a draft of a state library, whose fields can no longer be read.
  const unreadable = {
    get scale(): never {
      throw new Error('boom');
    },
  };
  expect(start(unreadable)).toEqual(because('boom'));
  // This one can be on offer later.
  const flaw = new RangeError('priceScale: "logarithmic" is not in "available"');
  expect(start({ scale: 'logarithmic' }, [])).toEqual({ choice: { scale: 'logarithmic' }, flaws: [flaw] });
});
