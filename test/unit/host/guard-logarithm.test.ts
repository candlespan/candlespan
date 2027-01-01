import { expect, test, vi } from 'vitest';
import { guardLogarithm } from '../../../src/host/guard-logarithm.ts';
import type { Logarithm } from '../../../src/module-types.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';

/** The logarithm with something wrong in it, `fail` hears of that. */
function guarded(wrong: { [Name in keyof Logarithm]?: unknown } = {}) {
  const fail = vi.fn<(cause: unknown) => void>();
  return { fail, own: guardLogarithm({ ...logarithm, ...wrong } as Logarithm, fail) };
}

const TICKS = [{ min: 1, max: 100 }, 200, 0.01, 40, 0] as const;

test('what is right goes through unchanged', () => {
  const { fail, own } = guarded();
  expect([own.to(100), own.from(2), own.ticks(...TICKS)]).toEqual([
    Math.log(100),
    Math.exp(2),
    logarithm.ticks(...TICKS),
  ]);
  expect(own.to(1)).toBe(0);
  expect(fail).not.toHaveBeenCalled();
});

test('a throw is told once, and then every answer is NaN or empty', () => {
  const boom = new Error('boom');
  let asked = 0;
  const fails = () => {
    if (++asked >= 3) {
      throw boom;
    }
    return 1;
  };
  const { fail, own } = guarded({ to: fails, from: () => ++asked, ticks: () => (asked++, [1]) });
  expect([own.to(1), own.to(2)]).toEqual([1, 1]);
  expect(fail).not.toHaveBeenCalled();
  expect(own.to(3)).toBeNaN();
  for (let i = 0; i < 1000; i++) {
    expect([own.to(1), own.from(1), own.ticks(...TICKS)]).toEqual([NaN, NaN, []]);
  }
  expect(asked).toBe(3);
  expect(fail.mock.calls).toEqual([[boom]]);
});

test('who hears of the failure can already ask again', () => {
  const answers: unknown[] = [];
  const own: Logarithm = guardLogarithm({ ...logarithm, from: () => NaN }, () => answers.push(own.to(1), own.from(1)));
  expect(own.from(5)).toBeNaN();
  expect(answers).toEqual([NaN, NaN]);
});

for (const [name, given, gives, message] of [
  ['to', 5, NaN, '"to" gave NaN for 5'],
  ['to', 0.5, Infinity, '"to" gave Infinity for 0.5'],
  ['to', 5, -Infinity, '"to" gave -Infinity for 5'],
  ['to', 5, '1', '"to" gave string for 5'],
  ['to', 5, undefined, '"to" gave undefined for 5'],
  ['from', 5, NaN, '"from" gave NaN for 5'],
  ['from', 1.5, '1', '"from" gave string for 1.5'],
] as const) {
  test(`${name} that gives ${typeof gives === 'string' ? 'a text' : gives}: a failure`, () => {
    const { fail, own } = guarded({ [name]: () => gives });
    expect(own[name](given)).toBeNaN();
    expect(fail.mock.calls).toEqual([[new TypeError(message)]]);
  });
}

test('from that gives Infinity is none', () => {
  const { fail, own } = guarded();
  expect([own.from(1e9), own.from(-1e9)]).toEqual([Infinity, 0]);
  expect(fail).not.toHaveBeenCalled();
});

for (const gives of [undefined, null, 5, '15', { length: 1 }, [1, '5']]) {
  test(`ticks that gives ${JSON.stringify(gives)}: a failure`, () => {
    const { fail, own } = guarded({ ticks: () => gives });
    expect(own.ticks(...TICKS)).toEqual([]);
    expect(fail.mock.calls).toEqual([[new TypeError('"ticks" gave no list of numbers')]]);
  });
}

test('the functions keep their object', () => {
  class Own implements Logarithm {
    readonly #base = Math.LN2;
    to(price: number) {
      return Math.log(price) / this.#base;
    }
    from(place: number) {
      return Math.exp(place * this.#base);
    }
    ticks() {
      return [this.from(2)];
    }
  }
  const fail = vi.fn();
  const own = guardLogarithm(new Own(), fail);
  expect(own.to(8)).toBeCloseTo(3, 12);
  expect(own.from(3)).toBeCloseTo(8, 12);
  expect(own.ticks(...TICKS)[0]).toBeCloseTo(4, 12);
  expect(fail).not.toHaveBeenCalled();
});
