import { describe, expect, test } from 'vitest';
import { RUN_TEXTS } from '../../../src/run/problem.ts';
import { run, scriptBars, scriptOf } from '../../helpers/scripts/program.ts';

/** A script with one average, made on line 3. `rule` is what the function for a bar does, from line 5 on. */
const withAverage = (...rule: string[]) =>
  scriptOf(`start() {
  const average = _script.ema.call(void 0, 2)
  return (bar) => {
    ${rule.join('\n')}
} }`);

const broken = (text: keyof typeof RUN_TEXTS, name: string, line: number) => ({
  problem: { text: RUN_TEXTS[text], values: { name }, line },
});

test('called once for every bar: values', () => {
  expect(run(withAverage('return { value: average(bar.close) }'))).toHaveProperty('values');
});

describe('exactly once for every bar', () => {
  test.each([
    ['twice', 6, ['const value = average(bar.close)', 'return { value: value + average(bar.close) }']],
    ['at every second bar', 3, ['return { value: bar.time % 2 ? null : average(bar.close) }']],
    ['never', 3, ['return { value: bar.close }']],
    ['in an if from bar 5 on', 3, ['if (bar.time >= 5) return { value: average(bar.close) }']],
  ])('%s: line %i', (_, line, rule) => {
    expect(run(withAverage(...rule))).toEqual(broken('once', 'ema', line));
  });

  test('in "start": the line of this call and not of the good one', () => {
    const program = scriptOf(`start() {
      const average = _script.sma.call(void 0, 2)
      average(100)
      return (bar) => ({ value: average(bar.close) })
    }`);
    expect(run(program)).toEqual(broken('once', 'sma', 4));
  });

  test('two functions of the same kind are counted one by one', () => {
    const two = (row: string) =>
      scriptOf(`start() {
        const quick = _script.sma.call(void 0, 2)
        const calm = _script.sma.call(void 0, 5)
        return (bar) => ({ ${row} })
      }`);
    expect(run(two('value: quick(bar.close) - calm(bar.close)'))).toHaveProperty('values');
    expect(run(two('value: quick(bar.close)'))).toEqual(broken('once', 'sma', 4));
    expect(run(two('value: calm(bar.close)'))).toEqual(broken('once', 'sma', 3));
    expect(run(two('value: quick(bar.close) - quick(bar.close)'))).toEqual(broken('once', 'sma', 5));
  });
});

test('a call that finds the stack full stops the script, also if it catches that and calls again', () => {
  // At each bar all the way back from the end of the stack, until there is room for it. Nobody knows how far the first call came.
  const program = scriptOf(`start() {
    const average = _script.sma.call(void 0, 2)
    const deep = (value) => {
      let result
      try { result = deep(value) } catch {}
      return result ?? average(value)
    }
    return (bar) => ({ value: deep(bar.close) })
  }`);
  const once = scriptOf('start() { const average = _script.sma(2); return (bar) => ({ value: average(bar.close) }) }');
  const bars = scriptBars(40);
  const found = run(program, bars);
  // With luck there was room at the first try, and then the values are right.
  if ('problem' in found) {
    expect(found.problem.text).toBe(RUN_TEXTS.once);
  } else {
    expect(found).toEqual(run(once, bars));
  }
});

test('made in the rule', () => {
  const program = scriptOf(`start() {
    return (bar) => {
      return { value: _script.sma.call(void 0, 2)(bar.close) }
  } }`);
  expect(run(program)).toEqual(broken('made', 'sma', 4));
});

test.each(['0', '-1', '1.5', '"20"', '', 'NaN', 'Infinity'])('sma(%s) has no length', (length) => {
  const program = scriptOf(`start() {
    const average = _script.sma(${length})
    return (bar) => ({ value: average(bar.close) })
  }`);
  expect(run(program)).toEqual(broken('length', 'sma', 3));
});

test.each(['bar', '"5"', 'null', ''])('ema(%s) needs a number', (value) => {
  expect(run(withAverage(`return { value: average(${value}) }`))).toEqual(broken('number', 'ema', 5));
});

test('ema(NaN) is fine', () => {
  expect(run(withAverage('return { value: average(bar.time === 0 ? NaN : bar.close) }'))).toHaveProperty('values');
});

describe('a script that catches the error is stopped all the same', () => {
  test('in the rule', () => {
    const rule = ['try { average("5") } catch {}', 'return { value: bar.close }'];
    expect(run(withAverage(...rule))).toEqual(broken('number', 'ema', 5));
  });

  test('in the rule, with an error of its own after it', () => {
    const rule = ['try { average("5") } catch {', 'throw new Error("own") }'];
    expect(run(withAverage(...rule))).toEqual(broken('number', 'ema', 5));
  });

  test('in "start", also without a bar', () => {
    const program = scriptOf(`start() {
      try { _script.sma(0) } catch {}
      return (bar) => ({ value: bar.close })
    }`);
    expect(run(program)).toEqual(broken('length', 'sma', 3));
    expect(run(program, [])).toEqual(broken('length', 'sma', 3));
  });

  test('the first one counts', () => {
    const rule = ['try { average("5") } catch {}', 'try { _script.sma(2) } catch {}', 'return { value: 1 }'];
    expect(run(withAverage(...rule))).toEqual(broken('number', 'ema', 5));
  });
});

describe('the brackets and the values of each function', () => {
  const inRule = (made: string, called: string) =>
    scriptOf(`start() {
      const it = _script.${made}
      return (bar) => ({ value: Number(it(${called})) })
    }`);

  test.each([
    ['swingHigh(5)', 'lengths'],
    ['swingLow(5, 0)', 'lengths'],
    ['swingHigh(5, 2.5)', 'lengths'],
    ['change(0)', 'length'],
    ['atr()', 'length'],
    ['total(20)', 'nothing'],
    ['crosses(5)', 'nothing'],
    ['barsAgo(1)', 'nothing'],
    ['keep(0)', 'nothing'],
    ['trueRange(14)', 'nothing'],
    ['total()', 'history'],
  ] as const)('%s: %s', (made, text) => {
    expect(run(inRule(made, 'bar.close'))).toEqual(broken(text, made.split('(')[0]!, 3));
  });

  test.each([
    ['atr(5)', 'bar.close', 'bar'],
    ['atr(5)', 'null', 'bar'],
    ['trueRange()', '{ high: 1, low: 0 }', 'bar'],
    ['crosses()', '1', 'two'],
    ['crossesAbove()', '1, "2"', 'two'],
    ['barsAgo()', '1', 'condition'],
    ['barsAgo()', 'bar.newday', 'condition'],
    ['keep()', 'NaN, 1', 'condition'],
    ['keep()', 'true, "5"', 'number'],
  ] as const)('%s called with %s: %s', (made, called, text) => {
    expect(run(inRule(made, called))).toEqual(broken(text, made.split('(')[0]!, 4));
  });

  test.each([
    ['change()', 'bar.close'],
    ['change(undefined)', 'bar.close'],
    ['trueRange()', '{ high: 2, low: 1, close: 1 }'],
  ])('%s called with %s is fine', (made, called) => {
    expect(run(inRule(made, called))).toHaveProperty('values');
  });

  test("total with history: 'all' adds up", () => {
    const program = scriptOf(
      "history: 'all', start() { const all = _script.total(); return () => ({ value: all(2) }) }",
    );
    expect(run(program, scriptBars(3))).toMatchObject({ values: { value: new Float64Array([2, 4, 6]) }, all: true });
  });
});
