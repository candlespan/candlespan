import { describe, expect, test } from 'vitest';
import type { Bar } from '../../../src/types.ts';
import { count, fresh, INPUTS, laterValues, minutes, settled, SYMBOL } from '../../helpers/later-values.ts';

const closesOf = (bars: readonly Bar[]) => bars.map(({ close }) => close);

describe('what a run gets, and when', () => {
  test('not in update, but right after it, with frozen bars and only what it needs', () => {
    const { update, calls, clock, bars } = laterValues();
    update({ bars });
    update({ bars });
    expect(calls).toHaveLength(0);
    clock.advance(0);
    expect(calls).toHaveLength(1);
    const { request } = calls[0]!;
    expect(request.bars).toBe(bars);
    expect(request).toStrictEqual({
      bars,
      inputs: { length: 3, width: 1.5 },
      complete: true,
      symbol: SYMBOL,
      interval: '1m',
    });
    expect([request.inputs, request.symbol].every(Object.isFrozen)).toBe(true);
  });

  test('runs: close', async () => {
    const { update, price, calls, clock, answer, bars } = laterValues({ runs: undefined });
    update();
    clock.advance(0);
    const { request } = calls[0]!;
    expect([closesOf(request.bars), request.bars.map(({ closed }) => closed)]).toEqual([
      [10, 11, 12, 13],
      [undefined, undefined, undefined, true],
    ]);
    for (const i of [0, 1, 2]) {
      expect(request.bars[i]).toBe(bars[i]);
    }
    expect([request.bars, ...request.bars].every(Object.isFrozen)).toBe(true);
    await answer();
    for (let i = 0; i < 20; i++) {
      price(20 + i);
      clock.advance(10);
    }
    expect(calls).toHaveLength(1);
    const six = minutes([10, 11, 12, 13, 39, 15]);
    update({ bars: six });
    clock.advance(0);
    expect([calls.length, closesOf(calls[1]!.request.bars), calls[1]!.request.known]).toEqual([
      2,
      [10, 11, 12, 13, 39],
      4,
    ]);
    await answer();
    const closed = Object.freeze([...six.slice(0, -1), { ...six.at(-1)!, closed: true }]);
    update({ bars: closed });
    clock.advance(0);
    expect(calls[2]!.request.bars).toBe(closed);
  });

  test('runs: close, and a single open bar: no call', () => {
    const { update, calls, clock, later } = laterValues({ runs: 'close' });
    update({ bars: minutes([10]) });
    clock.advance(5000);
    expect([calls.length, later.read().says]).toEqual([0, { is: 'nothing' }]);
  });

  test('ten prices during a run: one more run, with the last of them and known 4', async () => {
    const { update, price, calls, clock, answer, values, bars } = laterValues();
    update();
    clock.advance(0);
    for (let i = 0; i < 10; i++) {
      price(20 + i);
      clock.advance(1);
    }
    expect(calls).toHaveLength(1);
    await answer();
    expect([calls.length, closesOf(calls[1]!.request.bars), calls[1]!.request.known]).toEqual([
      2,
      [10, 11, 12, 13, 29],
      4,
    ]);
    // The value of the old price stands there for now.
    expect(values()).toEqual(fresh(bars));
    await answer();
    expect(values()).toEqual(fresh(minutes([10, 11, 12, 13, 29])));
    clock.advance(10_000);
    expect(calls).toHaveLength(2);
  });

  test('the newest bar of a run is not confirmed until a run got it as closed, also when the next one has begun', async () => {
    const { begun, update, clock, answer, later, bars } = laterValues();
    await begun();
    expect(later.read().unconfirmed).toBe(4);
    update({ bars: minutes([10, 11, 12, 13, 14, 15]) });
    expect(later.read().unconfirmed).toBe(4);
    clock.advance(0);
    await answer();
    expect(later.read().unconfirmed).toBe(5);
    update({ bars: [...bars, { ...minutes([15], 5)[0]!, closed: true }] });
    expect(later.read().unconfirmed).toBe(5);
    clock.advance(0);
    await answer();
    expect(later.read().unconfirmed).toBe(-1);
  });

  test('a price that is back where it was before the call: no call', async () => {
    const { begun, price, calls, clock } = laterValues();
    await begun();
    price(20);
    price(14);
    clock.advance(1000);
    expect(calls).toHaveLength(1);
  });

  test('from: the list is whole again and equals a fresh one', async () => {
    const chart = laterValues();
    await chart.begun();
    const six = minutes(count(6));
    chart.update({ bars: six });
    chart.clock.advance(0);
    expect(chart.calls[1]!.request.known).toBe(4);
    await chart.answer();
    expect(chart.values()).toEqual(fresh(six));
  });

  test('from: colors that only one of the two answers has stay at their bars', async () => {
    const chart = laterValues();
    const colors = () =>
      Object.entries(chart.later.read().values!)
        .filter(([name]) => name !== 'value')
        .map(([, places]) => Array.from(places));
    chart.update();
    chart.clock.advance(0);
    await chart.answer({
      type: 'values',
      warmup: 0,
      values: { value: { values: [1, 2, 3, 4, 5], colors: ['color', null, 'color', null, null] } },
    });
    expect(colors()).toEqual([[0, NaN, 0, NaN, NaN]]);
    chart.update({ bars: minutes(count(6)) });
    chart.clock.advance(0);
    await chart.answer({ type: 'values', warmup: 0, from: 4, values: { value: [5, 6] } });
    expect(colors()).toEqual([[0, NaN, 0, NaN, NaN, NaN]]);
    chart.update({ bars: minutes(count(7)) });
    chart.clock.advance(0);
    await chart.answer({
      type: 'values',
      warmup: 0,
      from: 5,
      values: { value: { values: [6, 7], colors: [null, 'color'] } },
    });
    expect(colors()).toEqual([[0, NaN, 0, NaN, NaN, NaN, 0]]);
  });

  test('50 older bars during the run: the values stand 50 places further right, and the next run has all bars and no known', async () => {
    const chart = laterValues();
    chart.update({ complete: false });
    chart.clock.advance(0);
    const all = minutes([...count(50, 100), ...count(5)], -50);
    chart.update({ bars: all });
    await chart.answer();
    const old = fresh(minutes(count(5)), { complete: false });
    expect(chart.values()).toEqual([...Array<number>(50).fill(NaN), ...old]);
    expect(chart.later.read().newest).toBe(54);
    const { request } = chart.calls[1]!;
    expect([request.bars, 'known' in request]).toEqual([all, false]);
    await chart.answer();
    expect(chart.values()).toEqual(fresh(all, { complete: false }));
  });

  test('complete turns true: one run without known, and the values stay meanwhile', async () => {
    const chart = laterValues();
    await chart.begun({ complete: false });
    chart.update({ complete: true });
    chart.clock.advance(0);
    expect(chart.calls).toHaveLength(2);
    expect('known' in chart.calls[1]!.request).toBe(false);
    expect(chart.values()).toEqual(fresh(chart.bars, { complete: false }));
    await chart.answer();
    expect(chart.values()).toEqual(fresh(chart.bars));
  });
});

test('older bars change a value that was shown: `changed`, until another input. A new bar and a price leave it', async () => {
  const chart = laterValues();
  const answer = async (value: number) => {
    const { bars } = chart.calls.at(-1)!.request;
    await chart.answer({ type: 'values', values: { value: bars.map(() => value) }, warmup: 0 });
    return chart.later.read().changed;
  };
  chart.update({ complete: false });
  chart.clock.advance(0);
  expect(await answer(7)).toBe(false);
  const older = async (at: number, value: number) => {
    chart.update({ bars: minutes([...Array<number>(-at).fill(100), ...count(5)], at) });
    chart.clock.advance(0);
    return answer(value);
  };
  expect(await older(-10, 7)).toBe(false);
  expect(await older(-20, 8)).toBe(true);
  chart.price(50);
  chart.clock.advance(0);
  expect(await answer(8)).toBe(true);
  chart.later.setInputs({ ...INPUTS, length: 4 });
  expect(chart.later.read().changed).toBe(false);
});

describe('what ends a run', () => {
  type Chart = ReturnType<typeof laterValues>;
  const ends: Record<string, (chart: Chart) => void> = {
    'the symbol': ({ update }) => update({ symbol: { ...SYMBOL, id: 'MSFT' } }),
    'its tick size': ({ update }) => update({ symbol: { ...SYMBOL, tickSize: 0.5 } }),
    'the time zone': ({ update }) => update({ symbol: { ...SYMBOL, timezone: 'Asia/Tokyo' } }),
    'the interval': ({ update }) => update({ interval: '5m' }),
    'the length': ({ later }) => later.setInputs({ ...INPUTS, length: 4 }),
    'the width': ({ later }) => later.setInputs({ ...INPUTS, width: 2 }),
    'leave()': ({ later }) => later.leave(),
    'destroy()': ({ later }) => later.destroy(),
  };
  for (const [name, end] of Object.entries(ends)) {
    test(`${name}: the signal aborts, the values are gone at once, and an answer of before changes nothing`, async () => {
      const chart = laterValues();
      await chart.begun();
      chart.price(20);
      chart.clock.advance(0);
      const old = chart.calls[1]!;
      expect([chart.values() === null, old.signal.aborted]).toEqual([false, false]);
      end(chart);
      expect([chart.values(), old.signal.aborted]).toEqual([null, true]);
      // It ignores its signal, and the new run does not wait for it.
      chart.clock.advance(0);
      expect(chart.calls).toHaveLength(/leave|destroy/.test(name) ? 2 : 3);
      old.answer();
      await settled();
      expect([chart.values(), chart.report.mock.calls]).toEqual([null, []]);
      if (!/leave|destroy/.test(name)) {
        await chart.answer();
        expect(chart.values()).not.toBeNull();
      }
    });
  }

  test('the same symbol in another object, a color, equal bars in new objects: no call and all values', async () => {
    const chart = laterValues();
    await chart.begun();
    const before = chart.values();
    chart.update({ symbol: { ...SYMBOL }, bars: minutes(count(5)) });
    chart.later.setInputs({ ...INPUTS, color: '#000000' });
    chart.clock.advance(5000);
    expect([chart.calls.length, chart.values()]).toEqual([1, before]);
  });

  test('two studies of the same kind answer the other way round: each has its own values', async () => {
    const [a, b] = [laterValues(), laterValues(undefined, { ...INPUTS, length: 2 })];
    for (const { update, clock } of [a, b]) {
      update();
      clock.advance(0);
    }
    await b.answer();
    await a.answer();
    expect([a.values(), b.values()]).toEqual([fresh(a.bars), fresh(a.bars, { inputs: { ...INPUTS, length: 2 } })]);
  });

  test('every signal has aborted once its call is over', async () => {
    const chart = laterValues();
    await chart.begun();
    chart.price(20);
    chart.clock.advance(0);
    await chart.fail();
    expect(chart.calls.map(({ signal }) => signal.aborted)).toEqual([true, true]);
  });
});

describe('a value that is late', () => {
  test('a price that lacks 300 ms: late. 1000 ms: none, and not in the values. The other values stay', async () => {
    const chart = laterValues();
    await chart.begun();
    const old = chart.values()!;
    chart.price(20);
    const looks = [0, 300, 700].map((time) => {
      chart.clock.advance(time);
      return [chart.later.read().look, chart.values()];
    });
    expect(looks).toEqual([
      ['full', old],
      ['late', old],
      ['none', [...old.slice(0, 4), NaN]],
    ]);
    expect(chart.later.read().newest).toBe(4);
  });

  test('a quiet market and a study that hangs: redraw at 250 and at 1000 ms, without any update', async () => {
    const chart = laterValues();
    await chart.begun();
    chart.price(20);
    const times: number[] = [];
    const start = chart.clock.now();
    chart.redraw.mockImplementation(() => void times.push(chart.clock.now() - start));
    chart.clock.advance(50_000);
    expect(times).toEqual([250, 1000]);
  });

  test('a price that came 60 s ago, first drawn now: a dash in the first reading, and the answer in full', async () => {
    const chart = laterValues();
    await chart.begun();
    chart.price(20, { waited: 60_000 });
    expect([chart.later.read().look, chart.values()!.at(-1)]).toEqual(['none', NaN]);
    chart.clock.advance(0);
    await chart.answer();
    expect([chart.later.read().look, chart.values()]).toEqual(['full', fresh(chart.bars)]);
  });

  test('a price that was first drawn after 200 ms is late 50 ms later', async () => {
    const chart = laterValues();
    await chart.begun();
    chart.price(20, { waited: 200 });
    chart.clock.advance(49);
    expect(chart.later.read().look).toBe('full');
    chart.clock.advance(1);
    expect(chart.later.read().look).toBe('late');
  });

  test('the price goes and comes back: in time', async () => {
    const chart = laterValues();
    await chart.begun();
    chart.price(20);
    chart.clock.advance(200);
    chart.price(14);
    chart.clock.advance(5000);
    expect([chart.later.read().look, chart.values()]).toEqual(['full', fresh(chart.bars)]);
  });

  test('a price during a run counts from when it came, also after the answer', async () => {
    const chart = laterValues();
    chart.update();
    chart.clock.advance(100);
    chart.price(20);
    chart.clock.advance(300);
    await chart.answer();
    expect(chart.later.read().look).toBe('late');
    chart.clock.advance(700);
    expect(chart.later.read().look).toBe('none');
  });

  test('a new bar begins: the old one is late, the new one has none', async () => {
    const chart = laterValues();
    await chart.begun();
    const old = chart.values()!;
    chart.update({ bars: minutes(count(6)) });
    chart.clock.advance(300);
    expect(chart.later.read()).toMatchObject({ look: 'late', newest: 4 });
    expect(chart.values()).toEqual([...old, NaN]);
  });

  test('close: the bar closes and the answer takes 3 s', async () => {
    const chart = laterValues({ runs: 'close' });
    await chart.begun();
    expect(chart.later.read()).toMatchObject({ look: 'full', newest: 3 });
    const old = chart.values()!;
    chart.update({ bars: minutes(count(6)) });
    const seen = [0, 249, 1, 750, 2000].map((time) => {
      chart.clock.advance(time);
      const { look, newest } = chart.later.read();
      return [look, newest];
    });
    expect(seen).toEqual([
      ['full', 3],
      ['full', 3],
      ['late', 3],
      ['none', 3],
      ['none', 3],
    ]);
    // The bar that it belongs to is there, so its value is too.
    expect(chart.values()).toEqual([...old, NaN]);
    await chart.answer();
    expect(chart.later.read()).toMatchObject({ look: 'late', newest: 4 });
    chart.clock.advance(2000);
    expect(chart.later.read()).toMatchObject({ look: 'full', newest: 4 });
  });
});

describe('what the row says', () => {
  test('the first answer is missing for 1 s: calculating, with a redraw', async () => {
    const chart = laterValues();
    chart.update();
    chart.clock.advance(999);
    expect([chart.later.read().says, chart.redraw.mock.calls.length]).toEqual([{ is: 'nothing' }, 0]);
    chart.clock.advance(1);
    expect([chart.later.read().says, chart.redraw.mock.calls.length]).toEqual([{ is: 'calculating' }, 1]);
    await chart.answer();
    expect(chart.later.read().says).toEqual({ is: 'nothing' });
  });

  test('before that second is over it says nothing, also on a page that has been open for long', async () => {
    const chart = laterValues();
    chart.clock.advance(3_600_000);
    chart.update();
    chart.clock.advance(999);
    expect(chart.later.read().says).toEqual({ is: 'nothing' });
  });

  test('with values it says nothing about older bars, although there are some', async () => {
    const chart = laterValues();
    await chart.begun({ complete: false });
    expect(chart.later.read().says).toEqual({ is: 'nothing' });
  });

  test('warmup 10 for 5 bars that are not all: loading older, history 10', async () => {
    const chart = laterValues();
    chart.update({ complete: false });
    chart.clock.advance(0);
    await chart.answer({ type: 'values', values: { value: [1, 2, 3, 4, 5] }, warmup: 10 });
    expect([chart.later.read(), chart.later.history]).toMatchObject([
      { values: null, says: { is: 'loading older' } },
      10,
    ]);
  });

  test('a note, as long as the values are there', async () => {
    const chart = laterValues();
    chart.update();
    chart.clock.advance(0);
    const note = { text: 'Without the trades of today' };
    await chart.answer({ type: 'values', values: { value: [1, 2, 3, 4, 5] }, warmup: 0, note });
    expect(chart.later.read()).toMatchObject({ says: { is: 'note', text: note }, press: null });
    chart.later.setInputs({ ...INPUTS, length: 4 });
    expect(chart.later.read().says).toEqual({ is: 'nothing' });
  });

  test('read gives the same object until something changes', async () => {
    const chart = laterValues();
    await chart.begun();
    const first = chart.later.read();
    expect(chart.later.read()).toBe(first);
    chart.price(20);
    const second = chart.later.read();
    expect(second).not.toBe(first);
    chart.clock.advance(100);
    await chart.answer();
    expect(chart.later.read()).not.toBe(second);
  });
});

describe('what an answer is worth when bars go, open or come in front', () => {
  test('fewer bars, and the last one is open again: its value of a closed bar is gone, also after the next answer', async () => {
    const { begun, update, calls, clock, answer, values, bars } = laterValues();
    await begun();
    const four = bars.slice(0, 4);
    update({ bars: four });
    expect(values()).toEqual([...fresh(bars).slice(0, 3), NaN]);
    clock.advance(0);
    expect(calls.at(-1)!.request.known).toBe(3);
    await answer();
    expect(values()).toEqual(fresh(four));
  });

  test('close: the only closed bar is an open one now, so it has no value, at once and for ever', async () => {
    const { begun, update, calls, clock, later, values } = laterValues({ runs: 'close' });
    const [first] = minutes([12]);
    await begun({ bars: [{ ...first!, closed: true }] });
    expect(values()).toHaveLength(1);
    update({ bars: minutes([13]) });
    expect([values(), later.read().newest]).toEqual([null, -1]);
    clock.advance(120_000);
    expect([values(), calls.length]).toEqual([null, 1]);
  });
});

test('a page that was busy for 2 s: the first timer that comes redraws a value that is too old, and a frame before it does not read it', async () => {
  const { begun, price, later, clock, redraw } = laterValues();
  await begun();
  price(20);
  expect(later.read().look).toBe('full');
  // Every timer is as late as the page was busy.
  const { now } = clock;
  clock.now = () => now.call(clock) + 2000;
  expect(later.read().look).toBe('none');
  clock.advance(0);
  expect(redraw).toHaveBeenCalled();
});

describe('a study that hears of its end and calls back at once', () => {
  const other = { ...SYMBOL, id: 'MSFT' };

  test('a press: the run is one of the new symbol', () => {
    const { later, calls, clock, update } = laterValues();
    update();
    clock.advance(0);
    calls[0]!.signal.addEventListener('abort', () => later.press());
    update({ symbol: other });
    clock.advance(0);
    expect(calls.map(({ request }) => request.symbol.id)).toEqual(['AAPL', 'MSFT']);
  });

  test('another input: the run has the new one', () => {
    const { later, calls, clock, update } = laterValues();
    update();
    clock.advance(0);
    calls[0]!.signal.addEventListener('abort', () => later.press());
    later.setInputs({ ...INPUTS, length: 4 });
    clock.advance(0);
    expect(calls.map(({ request }) => request.inputs.length)).toEqual([3, 4]);
  });

  test('destroy: nothing is left', () => {
    const { later, calls, clock, update } = laterValues();
    update();
    clock.advance(0);
    calls[0]!.signal.addEventListener('abort', () => later.destroy());
    update({ symbol: other });
    clock.advance(60_000);
    expect([calls.length, clock.waiting, later.read().values]).toEqual([1, 0, null]);
  });
});
