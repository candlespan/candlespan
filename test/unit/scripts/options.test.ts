import { expect, test } from 'vitest';
import { checkedOptions } from '../../../src/scripts/options.ts';

const load = () => Promise.resolve([]);
const good = { sandbox: '/sandbox.html', storage: { load } };

test('the defaults', () => {
  expect(checkedOptions(good)).toMatchObject({
    run: 1000,
    lag: 1000,
    bars: 50_000,
    runs: 'price',
    title: 'My scripts',
    blocked: [],
    onError: console.error,
  });
});

test('each border fits, and `undefined` is the default', () => {
  for (const limits of [
    { run: 50, lag: 0, bars: 5000 },
    { run: 10_000, lag: 1000, bars: 50_000 },
  ]) {
    expect(checkedOptions({ ...good, limits })).toMatchObject(limits);
  }
  expect(checkedOptions({ ...good, limits: { run: undefined }, runs: undefined, blocked: undefined })).toMatchObject({
    run: 1000,
    runs: 'price',
    blocked: [],
  });
  expect(checkedOptions({ ...good, blocked: 'all' }).blocked).toBe('all');
});

test('a list of the page can change later without a change here', () => {
  const blocked = ['script:a'];
  const settings = checkedOptions({ ...good, blocked });
  blocked.push('script:b');
  expect(settings.blocked).toEqual(['script:a']);
});

test.each<[string, object, string]>([
  ['sandbox', { sandbox: '' }, 'be the address of sandbox.html, not ""'],
  ['sandbox', { sandbox: 'https://' }, 'be the address of sandbox.html, not "https://"'],
  ['storage.load', { storage: {} }, 'be a function, not undefined'],
  ['storage.load', { storage: undefined }, 'be a function, not undefined'],
  ['storage.watch', { storage: { load, watch: 5 } }, 'be a function, not 5'],
  ['crashNote', { crashNote: { read: load } }, 'have the functions read and write, not an object'],
  [
    'unsent',
    { storage: { load, save: load }, unsent: {} },
    'be null or have the functions read and write, not an object',
  ],
  ['storage.save', { unsent: null }, 'be a function, not undefined'],
  ['blocked', { blocked: 'x' }, 'be "all" or a list of ids that begin with "script:", not "x"'],
  ['blocked', { blocked: ['x'] }, 'be "all" or a list of ids that begin with "script:", not an object'],
  ['limits', { limits: 5 }, 'be an object, not 5'],
  ['limits.run', { limits: { run: 0 } }, 'be a number from 50 to 10000, not 0'],
  ['limits.run', { limits: { run: 10_001 } }, 'be a number from 50 to 10000, not 10001'],
  ['limits.run', { limits: { run: NaN } }, 'be a number from 50 to 10000, not NaN'],
  ['limits.lag', { limits: { lag: 1001 } }, 'be a number from 0 to 1000, not 1001'],
  ['limits.bars', { limits: { bars: 50_001 } }, 'be a whole number from 5000 to 50000, not 50001'],
  ['limits.bars', { limits: { bars: 5000.5 } }, 'be a whole number from 5000 to 50000, not 5000.5'],
  ['limits.bars', { limits: { bars: 4999 } }, 'be a whole number from 5000 to 50000, not 4999'],
  ['runs', { runs: 'tick' }, 'be "close" or "price", not "tick"'],
  ['title', { title: 5 }, 'be a text, not 5'],
  ['onError', { onError: null }, 'be a function, not null'],
  ['onScriptError', { onScriptError: 'x' }, 'be a function, not "x"'],
])('a wrong %s throws with its name', (name, change, what) => {
  expect(() => checkedOptions({ ...good, ...change })).toThrow(new RangeError(`scripts: "${name}" has to ${what}`));
});

test('no options at all', () => {
  expect(() => checkedOptions(undefined)).toThrow('scripts: "options" has to be an object, not undefined');
});
