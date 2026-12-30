import { expect, test } from 'vitest';
import { withOptions, type CompareLiveOptions } from '../../../src/compare/options.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';

const COLORS = ['#0891a8', '#a8456f', '#999900', '#bb8877', '#8f5a3c'];

test('the defaults', () => {
  const none = { search: undefined, onChange: undefined };
  expect(withOptions({}, {})).toEqual({ ...none, datafeeds: {}, max: 5, colors: COLORS, controls: true, legend: true });
});

test('what is missing stays, undefined is the default', () => {
  const search = async () => [];
  const first = withOptions({}, { max: 3, legend: false, colors: ['red'], search });
  const next = withOptions(first, { max: undefined, colors: undefined });
  expect([next.max, next.legend, next.colors, next.search]).toEqual([5, false, COLORS, search]);
  expect(withOptions(next, { search: undefined }).search).toBeUndefined();
  expect(first.max).toBe(3);
  const all = withOptions(
    {},
    { max: 3, colors: ['red'], controls: false, onChange: () => {}, datafeeds: { stocks: new FakeDatafeed() } },
  );
  expect(withOptions(all, {})).toEqual(all);
});

test('an instance of a class counts with what it has from it, also as the datafeeds', () => {
  class Mine {
    get max() {
      return 2;
    }
  }
  expect(withOptions({}, new Mine()).max).toBe(2);
});

test('what the page does with its lists later changes nothing', () => {
  const [colors, datafeeds] = [['red'], { stocks: new FakeDatafeed() } as Record<string, FakeDatafeed>];
  const settings = withOptions({}, { colors, datafeeds });
  colors.push('blue');
  datafeeds.more = new FakeDatafeed();
  expect([settings.colors, Object.keys(settings.datafeeds)]).toEqual([['red'], ['stocks']]);
});

test('`initial` belongs to the start only', () => {
  const first = withOptions({}, { initial: [] } as CompareLiveOptions);
  expect(first).not.toHaveProperty('initial');
  expect(() => withOptions(first, { initial: [] } as CompareLiveOptions)).toThrow(
    'compare: "initial" is what a chart starts with',
  );
});

test.each<[unknown, string]>([
  [{ maks: 1 }, 'unknown option "maks"'],
  [{ max: 0 }, '"max" must be a whole number from 1 to 20, got 0'],
  [{ max: 2.5 }, '"max" must be a whole number from 1 to 20, got 2.5'],
  [{ max: 21 }, '"max" must be a whole number from 1 to 20, got 21'],
  [{ max: '3' }, '"max" must be a whole number from 1 to 20, got 3'],
  [{ colors: [] }, '"colors" must be a list'],
  [{ colors: ['red', 5] }, '"colors" must be a list'],
  [{ colors: 'red' }, '"colors" must be a list'],
  [{ datafeeds: { a: {} } }, '"datafeeds" has no datafeed under the name "a"'],
  [{ datafeeds: { a: { getBars() {} } } }, '"datafeeds" has no datafeed under the name "a"'],
  [{ datafeeds: { a: null } }, '"datafeeds" has no datafeed under the name "a"'],
  [{ datafeeds: 5 }, '"datafeeds" must be an object'],
  [{ onChange: 'x' }, '"onChange" must be a function, got string'],
  [{ search: {} }, '"search" must be a function, got object'],
  [{ controls: 1 }, '"controls" must be a boolean, got number'],
  [{ legend: null }, '"legend" must be a boolean, got object'],
  [null, 'options must be an object'],
])('%o throws', (options, message) => {
  expect(() => withOptions({}, options as CompareLiveOptions)).toThrow(`compare: ${message}`);
});

test('from 1 to 20', () => {
  expect([withOptions({}, { max: 1 }).max, withOptions({}, { max: 20 }).max]).toEqual([1, 20]);
});
