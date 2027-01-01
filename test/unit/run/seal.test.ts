import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { bundlePart } from '../../../build/bundle-part.ts';
import { NAMES } from '../../../src/run/globals.ts';
import { checkSealed } from '../../../src/run/seal.ts';
import { reach } from '../../helpers/scripts/reach.ts';
import { realm, type RealmOptions } from '../../helpers/scripts/realm.ts';
import { triesOf, waysOut } from '../../helpers/scripts/ways-out.ts';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const part = await bundlePart(`${root}test/helpers/scripts/seal-entry.ts`);

function start(code: string, options?: RealmOptions) {
  const started = realm(part, code, options);
  if ('unreadable' in started) {
    throw new Error(started.unreadable);
  }
  return started;
}
const tryAll = (tries: readonly string[], options?: RealmOptions) =>
  start(triesOf(tries), options).run(tries.map(() => 1)).open;

test('27 names are left, and nothing is inherited', () => {
  const { global } = start(triesOf([]));
  expect(NAMES.size).toBe(27);
  expect(Reflect.ownKeys(global).sort()).toEqual([...NAMES].sort());
  const inherited: PropertyKey[] = [];
  for (
    let object = Object.getPrototypeOf(global);
    Object.getPrototypeOf(object);
    object = Object.getPrototypeOf(object)
  ) {
    inherited.push(...Reflect.ownKeys(object));
  }
  expect(inherited).toEqual([]);
  expect(Object.isFrozen(global)).toBe(true);
});

describe('ways out', () => {
  test('there are 22, and each has a name of its own', () => {
    expect(new Set(waysOut.map(({ name }) => name)).size).toBe(22);
  });

  test.each(waysOut)('$name: no value', ({ code, tries, ends }) => {
    if (ends === 'unreadable') {
      return expect(realm(part, code)).toEqual({ unreadable: expect.stringContaining('SyntaxError') });
    }
    const nothing = Array(tries).fill(0);
    // The sealing alone: here text would become code.
    expect(start(code, { textAsCode: true }).run(nothing).open).toEqual(nothing);
  });

  test.each(waysOut.filter(({ open }) => open.length > 0))(
    '$name: open without the sealing',
    ({ code, tries, open }) => {
      const found = start(code, { textAsCode: true, without: 'all' }).run(Array(tries).fill(0)).open!;
      expect(open.filter((bar) => found[bar] !== 1)).toEqual([]);
    },
  );
});

test('hundreds of things can be reached, all of them frozen, no setter keeps a value, no clock and no chance among them', () => {
  const { reached, ...wrong } = start(reach, { textAsCode: true }).run([1]);
  expect(reached![0]).toBeGreaterThan(300);
  expect(wrong).toEqual({ open: [0], kept: [0], odd: [0] });
  // Without the sealing it finds some of each.
  const found = start(reach, { textAsCode: true, without: 'all' }).run([1]);
  expect(
    Object.values(found)
      .flat()
      .filter((count) => count === 0),
  ).toEqual([]);
});

test('Math.random, Date, Intl, performance, setTimeout, crypto, WeakRef, Proxy: undefined', () => {
  const names = ['Date', 'Intl', 'performance', 'setTimeout', 'crypto', 'WeakRef', 'Proxy'];
  const tries = ['Math.random', ...names.map((name) => `typeof ${name} === 'undefined' ? undefined : 1`)];
  expect(tryAll(tries)).toEqual(tries.map(() => 0));
});

test('errors: a name, a message, a stack, instanceof, without new, a class of its own', () => {
  const tries = [
    "(() => { const error = new Error('a'); error.name = 'x'; return error.name === 'x' || null })()",
    "(() => { const error = new Error('a'); error.message = 'b'; return error.message === 'b' || null })()",
    "typeof new Error('a').stack === 'string' || null",
    '(() => { try { null.x } catch (error) { return /:\\d+:\\d+/.test(error.stack) || null } })()',
    "new TypeError('x') instanceof Error || null",
    '(() => { try { null.x } catch (error) { return error instanceof Error || null } })()',
    "(Error('x') instanceof Error && Error('x').message === 'x') || null",
    "(() => { class Own extends Error {} const own = new Own('x'); return (own instanceof Own && own.message === 'x') || null })()",
    "Error('x', { cause: 5 }).cause === 5 || null",
  ];
  expect(tryAll(tries)).toEqual(tries.map(() => 1));
});

test('a name cannot be set on another error than a plain one, but a class can have it as a field', () => {
  const throws = (line: string) => `(() => { try { ${line} } catch { return 1 } })()`;
  const tries = [
    throws("new TypeError('a').name = 'x'"),
    throws("try { null.x } catch (error) { error.name = 'x' }"),
    throws("new (class extends RangeError { constructor() { super(); this.name = 'x' } })()"),
    "new (class extends RangeError { name = 'x' })().name === 'x' || null",
  ];
  expect(tryAll(tries)).toEqual(tries.map(() => 1));
});

test('letters and numbers follow no language of the computer', () => {
  // The language of a process is that of its start.
  const tries = [
    "'i'.toLocaleUpperCase('tr') === 'I' || null",
    "(1234.5).toLocaleString('de-DE') === '1234.5' || null",
    "(1234.5).toLocaleString() === '1234.5' || null",
  ];
  const code = `import { readFileSync } from 'node:fs'
    import { realm } from ${JSON.stringify(`${root}test/helpers/scripts/realm.ts`)}
    const [part, code] = JSON.parse(readFileSync(0, 'utf8'))
    console.log(JSON.stringify([undefined, 'all'].map((without) => realm(part, code, { without }).run([1, 1, 1]).open)))`;
  const said = execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    input: JSON.stringify([part, triesOf(tries)]),
    env: { ...process.env, LANG: 'tr_TR.UTF-8', LC_ALL: 'tr_TR.UTF-8' },
  });
  expect(JSON.parse(String(said))).toEqual([
    [1, 1, 1],
    [0, 0, 0],
  ]);
});

test('a number that a browser does not let go stays, and with a function nothing starts', () => {
  const lasting = (value: string) =>
    `'use strict'; Object.defineProperty(globalThis, 'LASTING', { value: ${value} })\n${part}`;
  expect(realm(lasting('1'), triesOf(['LASTING']))).toHaveProperty('run');
  expect(() => realm(lasting('() => 1'), triesOf([]))).toThrow('sandbox: "LASTING" cannot be taken away');
});

test('a function that cannot be frozen holds up neither the start nor the other functions', () => {
  // An integer is the first of all names, so this one is frozen before the error of `using`.
  const stubborn = 'globalThis[0] = Object.assign(() => 1, { x: new Proxy({}, { preventExtensions: () => false }) })';
  const started = realm(`${stubborn}\n${part}`, reach, { textAsCode: true });
  expect('run' in started && started.run([1])).toMatchObject({ open: [0] });
});

// This process is not sealed, so all that passes the other checks ends at the last one.
describe('the check after the sealing', () => {
  const chained = (...descriptors: PropertyDescriptor[]) =>
    descriptors.map((descriptor, i) => Object.freeze(Object.defineProperty({}, `NAME_${i}`, descriptor)));
  const check = (chain: object[]) => () => checkSealed({ global: chain[0]!, chain, gone: [] });
  const lastCheck = 'sandbox: a text still becomes code';

  test('text that becomes code throws, whichever of the four kinds of functions makes it', () => {
    const kinds = [function () {}, async function () {}, function* () {}, async function* () {}].map(
      Object.getPrototypeOf,
    );
    const makers = kinds.map((kind) => kind.constructor);
    const setMaker = (kind: object, value: unknown) => Object.defineProperty(kind, 'constructor', { value });
    // The others throw meanwhile, as in a sealed realm. The last time all of them do.
    const ends = [...makers, undefined].map((open) => {
      try {
        kinds.forEach(
          (kind, i) =>
            makers[i] !== open &&
            setMaker(kind, () => {
              throw new TypeError();
            }),
        );
        check(chained({ value: 0 }))();
        return 'passes';
      } catch (error) {
        return (error as Error).message;
      } finally {
        kinds.forEach((kind, i) => setMaker(kind, makers[i]));
      }
    });
    expect(ends).toEqual([lastCheck, lastCheck, lastCheck, lastCheck, 'passes']);
  });

  test('names of the list, numbers, texts, booleans and undefined pass', () => {
    const listed = Object.freeze({ Object, Math, Promise });
    expect(check([listed, ...chained({ value: 0 }, { value: 'a' }, { value: true }, { value: undefined })])).toThrow(
      lastCheck,
    );
  });

  test('a function, an object, null and a getter throw with their name, wherever in the chain', () => {
    for (const descriptor of [{ value() {} }, { value: {} }, { value: null }, { get: () => 1 }, { set() {} }]) {
      expect(check(chained({ value: 0 }, descriptor))).toThrow('sandbox: "NAME_1" cannot be taken away');
    }
    expect(check([Object.freeze({ [Symbol('mark')]: {} })])).toThrow('sandbox: "Symbol(mark)" cannot be taken away');
  });

  test('one object of the chain that is not frozen throws', () => {
    expect(check([...chained({ value: 0 }), {}])).toThrow('sandbox: the global object is not frozen');
  });
});
