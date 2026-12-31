import { describe, expect, test, vi } from 'vitest';
import { count, INPUTS, laterValues, minutes, settled, SYMBOL } from '../../helpers/later-values.ts';

type Chart = ReturnType<typeof laterValues>;

/** Every call from now on fails at once. Returns the times of the calls. */
function failing(chart: Chart): number[] {
  const times: number[] = [];
  const { push } = chart.calls;
  chart.calls.push = (...calls) => {
    times.push(chart.clock.now());
    for (const call of calls) {
      call.fail(new Error('down'));
    }
    return push.apply(chart.calls, calls);
  };
  return times;
}

/** Promises settle between the steps. */
async function pass(chart: Chart, milliseconds: number, step = 500): Promise<void> {
  for (let time = 0; time < milliseconds; time += step) {
    chart.clock.advance(step);
    await settled();
  }
}

const problem = (again: 'bars' | 'change' | 'press') => ({ type: 'problem', problem: { text: 'No trades' }, again });

describe('a failure', () => {
  test('no value, one report, again after 2, 10 and 60 s, then never', async () => {
    const chart = laterValues();
    await chart.begun();
    const start = chart.clock.now();
    const times = failing(chart);
    chart.price(20);
    chart.clock.advance(0);
    await settled();
    expect(chart.later.read()).toEqual({
      values: null,
      says: { is: 'failed' },
      newest: -1,
      unconfirmed: -1,
      look: 'full',
      press: 'try',
      changed: false,
    });
    await pass(chart, 80_000);
    await pass(chart, 3_600_000, 60_000);
    expect(times.map((time) => time - start)).toEqual([0, 2000, 12_000, 72_000]);
    expect(chart.report.mock.calls).toEqual([[new Error('down')]]);
    // The first of them did not know yet that the values would go.
    expect(chart.calls.slice(1).map(({ request }) => request.known)).toEqual([4, undefined, undefined, undefined]);
  });

  test('a new price does not call, a closed bar does, and sets no new times', async () => {
    const chart = laterValues();
    const times = failing(chart);
    chart.update();
    chart.clock.advance(0);
    await settled();
    await pass(chart, 3000);
    chart.price(20);
    chart.update({ bars: minutes([9, ...count(4), 20], -1) }); // an older bar
    await pass(chart, 1000);
    expect(times).toEqual([0, 2000]);
    chart.update({ bars: minutes([9, ...count(4), 20, 21], -1) });
    await pass(chart, 200_000);
    expect(times).toEqual([0, 2000, 4000, 12_000, 72_000]);
  });

  test('nor does the first price behind a bar that had closed already', async () => {
    const chart = laterValues();
    const times = failing(chart);
    const closed = minutes(count(5));
    chart.update({ bars: [...closed.slice(0, -1), { ...closed.at(-1)!, closed: true }] });
    chart.clock.advance(0);
    await settled();
    chart.update({ bars: minutes([...count(5), 20]) });
    await pass(chart, 1500);
    expect(times).toEqual([0]);
    chart.update({ bars: minutes([...count(5), 20, 21]) });
    await pass(chart, 400, 100);
    expect(times).toEqual([0, 1500]);
  });

  test('after the last try no timer waits', async () => {
    const chart = laterValues();
    failing(chart);
    chart.update();
    await pass(chart, 80_000);
    expect(chart.clock.waiting).toBe(0);
  });

  test('a press: pressed, "calculating" at once and the same button, a second press does nothing, and the three times begin again', async () => {
    const chart = laterValues();
    chart.update();
    chart.clock.advance(0);
    await chart.fail();
    chart.redraw.mockClear();
    chart.later.press();
    expect(chart.redraw).toHaveBeenCalledOnce();
    chart.later.press();
    expect([chart.calls.length, chart.calls[1]!.request.pressed]).toEqual([2, true]);
    expect(chart.later.read()).toMatchObject({ values: null, says: { is: 'calculating' }, press: 'try' });
    const start = chart.clock.now();
    const times = failing(chart);
    await chart.fail();
    expect(chart.report).toHaveBeenCalledTimes(2);
    await pass(chart, 200_000);
    expect(times.map((time) => time - start)).toEqual([2000, 12_000, 72_000]);
    expect(chart.calls.slice(2).some(({ request }) => 'pressed' in request)).toBe(false);
  });

  test('a press while the call of a timer is on its way ends that one', async () => {
    const chart = laterValues();
    chart.update();
    chart.clock.advance(0);
    await chart.fail();
    chart.clock.advance(2000);
    expect(chart.calls).toHaveLength(2);
    chart.later.press();
    expect([chart.calls[1]!.signal.aborted, chart.calls[2]!.request.pressed]).toEqual([true, true]);
    chart.calls[1]!.answer();
    await settled();
    expect(chart.values()).toBeNull();
    await chart.answer();
    expect(chart.later.read()).toMatchObject({ says: { is: 'nothing' }, press: null });
  });

  test('a success after two failures: the next failure is reported', async () => {
    const chart = laterValues();
    chart.update();
    chart.clock.advance(0);
    await chart.fail();
    chart.clock.advance(2000);
    await chart.fail();
    expect(chart.report).toHaveBeenCalledTimes(1);
    chart.clock.advance(10_000);
    await chart.answer();
    chart.price(20);
    chart.clock.advance(0);
    await chart.fail(new Error('down again'));
    expect(chart.report.mock.calls).toEqual([[new Error('down')], [new Error('down again')]]);
  });

  test('a refused answer: the reason goes to report, the row says failed, no call in the hour after, but one for a closed bar', async () => {
    const chart = laterValues();
    chart.update();
    chart.clock.advance(0);
    await chart.answer({ type: 'values', values: { value: [1] }, warmup: 0 });
    expect(chart.report).toHaveBeenCalledExactlyOnceWith(expect.any(RangeError));
    expect(chart.later.read().says).toEqual({ is: 'failed' });
    chart.clock.advance(3_600_000);
    expect(chart.calls).toHaveLength(1);
    chart.update({ bars: minutes(count(6)) });
    chart.clock.advance(0);
    expect(chart.calls).toHaveLength(2);
  });

  test('the page answers a report at once with other inputs, or takes the indicator off', async () => {
    for (const answer of ['change', 'destroy'] as const) {
      const chart = laterValues();
      chart.report.mockImplementation(() =>
        answer === 'change' ? chart.later.setInputs({ ...INPUTS, length: 4 }) : chart.later.destroy(),
      );
      chart.update();
      chart.clock.advance(0);
      await chart.fail();
      expect([chart.calls.length, chart.later.read().says]).toEqual([answer === 'change' ? 2 : 1, { is: 'nothing' }]);
      if (answer === 'destroy') {
        expect(chart.clock.waiting).toBe(0);
      }
    }
  });
});

describe('a problem', () => {
  const news: Record<string, (chart: Chart) => void> = {
    price: ({ price }) => price(20),
    'new bar': ({ update }) => update({ bars: minutes(count(6)) }),
    'older bars': ({ update }) => update({ bars: minutes([8, 9, ...count(5)], -2) }),
    press: ({ later }) => later.press(),
    input: ({ later }) => later.setInputs({ ...INPUTS, length: 4 }),
  };
  test.each([
    ['bars', [0, 1, 1, 0, 1]],
    ['change', [0, 0, 0, 0, 1]],
    ['press', [0, 0, 0, 1, 1]],
  ] as const)('again: %s', async (again, expected) => {
    const calls = Object.values(news).map(async (tell) => {
      const chart = laterValues();
      chart.update();
      chart.clock.advance(0);
      await chart.answer(problem(again));
      const { press, says } = chart.later.read();
      expect([says, press]).toEqual([
        { is: 'problem', text: { text: 'No trades' } },
        again === 'press' ? 'start' : null,
      ]);
      // Only what the row offers can be pressed.
      if (press || tell !== news.press) {
        tell(chart);
      }
      chart.clock.advance(0);
      return chart.calls.length - 1;
    });
    expect(await Promise.all(calls)).toEqual(expected);
  });
});

test('a problem with again: bars, and then the same bars are all there are: it asks again', async () => {
  const chart = laterValues();
  chart.update({ complete: false });
  chart.clock.advance(0);
  await chart.answer(problem('bars'));
  chart.update({ complete: true });
  chart.clock.advance(0);
  expect(chart.calls.map(({ request }) => request.complete)).toEqual([false, true]);
});

test('a problem with again: bars, and a bar in the middle goes: it asks again', async () => {
  const chart = laterValues();
  chart.update();
  chart.clock.advance(0);
  await chart.answer(problem('bars'));
  chart.update({ bars: chart.bars.filter((_, i) => i !== 1) });
  chart.clock.advance(0);
  expect(chart.calls).toHaveLength(2);
});

test('a problem with again: bars, and as many bars with another one in the middle: it asks again', async () => {
  const chart = laterValues();
  chart.update();
  chart.clock.advance(0);
  await chart.answer(problem('bars'));
  chart.update({ bars: chart.bars.map((bar, i) => (i === 1 ? { ...bar, time: bar.time + 1000 } : bar)) });
  chart.clock.advance(0);
  expect(chart.calls).toHaveLength(2);
});

test('another symbol after a time without frames: nothing is painted with the old bars', async () => {
  const chart = laterValues();
  await chart.begun();
  chart.price(20);
  // The timer of `look` is late, and the page presses in every frame.
  const now = chart.clock.now.bind(chart.clock);
  chart.clock.now = () => now() + 2000;
  chart.redraw.mockImplementation(() => chart.later.press());
  chart.update({ symbol: { ...SYMBOL, id: 'other' } });
  chart.clock.advance(0);
  expect([chart.redraw.mock.calls.length, chart.calls.slice(1).map(({ request }) => request.symbol.id)]).toEqual([
    0,
    ['other'],
  ]);
});

describe('more', () => {
  const asks = async (bars: number, changes?: Parameters<typeof laterValues>[0]) => {
    const chart = laterValues(changes);
    chart.update({ complete: false });
    chart.clock.advance(0);
    await chart.answer({ type: 'more', bars });
    return chart;
  };
  const load = (chart: Chart, bars: number, complete = false) => {
    chart.update({ bars: minutes(count(bars), 5 - bars), complete });
    chart.clock.advance(0);
  };

  test('1200: asks the chart for bars until 1200 are there, then one call', async () => {
    const chart = await asks(1200);
    expect([chart.later.history, chart.later.read()]).toMatchObject([
      5,
      { values: null, says: { is: 'loading older' } },
    ]);
    load(chart, 1005);
    expect([chart.later.history, chart.calls.length]).toEqual([1005, 1]);
    load(chart, 2005);
    expect([chart.calls.length, chart.calls[1]!.request.bars.length]).toEqual([2, 2005]);
    // The values are on their way, so nothing more is loaded.
    expect(chart.later.history).toBeLessThan(2005);
  });

  test('with runs: close an open bar does not count', async () => {
    const chart = await asks(1200, { runs: 'close' });
    load(chart, 1200);
    expect([chart.later.history, chart.calls.length]).toEqual([1200, 1]);
    load(chart, 1201);
    expect(chart.calls).toHaveLength(2);
  });

  test('history ends before: one call with complete', async () => {
    const chart = await asks(1200);
    load(chart, 300, true);
    expect(chart.calls[1]!.request).toMatchObject({ complete: true, bars: { length: 300 } });
  });

  test('60,000: too much, history 0, and no call until so many are there', async () => {
    const chart = await asks(60_000);
    expect([chart.later.history, chart.later.read().says]).toEqual([0, { is: 'too much' }]);
    load(chart, 1005);
    expect(chart.calls).toHaveLength(1);
    load(chart, 60_000);
    expect(chart.calls).toHaveLength(2);
  });
});

test('destroy: no timer is left', async () => {
  const states: Record<string, (chart: Chart) => Promise<unknown> | void> = {
    'before the first call': ({ update }) => update(),
    'during it': ({ update, clock }) => (update(), clock.advance(0)),
    'after an answer': ({ begun }) => begun(),
    'with a late value': async (chart) => (await chart.begun(), chart.price(20)),
    'after a failure': async (chart) => (chart.update(), chart.clock.advance(0), await chart.fail()),
    'after a problem': async (chart) => (chart.update(), chart.clock.advance(0), await chart.answer(problem('bars'))),
    'after more': async (chart) => (
      chart.update({ complete: false }),
      chart.clock.advance(0),
      await chart.answer({ type: 'more', bars: 9 })
    ),
    'after a press': async (chart) => (chart.update(), chart.clock.advance(0), await chart.fail(), chart.later.press()),
  };
  for (const [name, reach] of Object.entries(states)) {
    const chart = laterValues();
    await reach(chart);
    chart.later.destroy();
    expect([name, chart.clock.waiting]).toEqual([name, 0]);
    vi.clearAllMocks();
    await settled();
    chart.clock.advance(3_600_000);
    expect([name, chart.redraw.mock.calls.length, chart.report.mock.calls.length]).toEqual([name, 0, 0]);
  }
});

test('a refused answer over a single open bar, then older bars in front: no call', async () => {
  const { update, clock, calls, answer } = laterValues();
  update({ bars: minutes([10], 3) });
  clock.advance(0);
  await answer({ type: 'values', values: {}, warmup: 0 });
  update({ bars: minutes([8, 9, 9.5, 10]) });
  clock.advance(5000);
  expect(calls).toHaveLength(1);
  // That bar has closed.
  update({ bars: minutes([8, 9, 9.5, 10, 11]) });
  clock.advance(0);
  expect(calls).toHaveLength(2);
});
