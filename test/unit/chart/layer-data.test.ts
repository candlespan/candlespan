import { describe, expect, test } from 'vitest';
import { LayerData } from '../../../src/chart/layer-data.ts';
import { FormatFailure } from '../../../src/chart/price-format.ts';
import type { Layer } from '../../../src/module-types.ts';
import type { Interval, SymbolInfo } from '../../../src/types.ts';
import { generateBars } from '../../helpers/bars.ts';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';

const symbol: SymbolInfo = { id: 'A', name: 'A', tickSize: 0.01, timezone: 'UTC', intervals: ['1D'] };
const data = { bars: generateBars(3), symbol, complete: false, interval: '1D' as Interval };

test('every layer hears of a change once, and one that comes later hears of the current bars', () => {
  const told: string[] = [];
  const layer = (name: string): Layer => ({ update: ({ bars }) => void told.push(`${name}${bars.length}`), draw() {} });
  const [a, b, c] = ['a', 'b', 'c'].map(layer);
  const layerData = new LayerData();
  let current = data;
  const update = (layers: Layer[][]) => {
    layerData.update(
      layers.map((layers) => ({ layers })),
      current,
    );
    return told.splice(0);
  };
  expect(update([[a!], [b!]])).toEqual(['a3', 'b3']);
  expect(update([[a!], [b!]])).toEqual([]);
  expect(update([[a!, c!]])).toEqual(['c3']);
  for (const change of [
    { bars: generateBars(4) },
    { interval: '1h' as const },
    { symbol: { ...symbol } },
    { complete: true },
  ]) {
    current = { ...current, ...change };
    expect([update([[a!]]).length, update([[a!]]).length]).toEqual([1, 0]);
  }
});

// What came for it alone while it was away, such as a price of another symbol, has not reached it.
test('one that was off the chart for a frame hears of the same bars again, and one in another place does not', () => {
  const told: string[] = [];
  const layer = (name: string): Layer => ({ update: () => void told.push(name), draw() {} });
  const [a, b] = [layer('a'), layer('b')];
  const layerData = new LayerData();
  for (const layers of [[a, b], [b, a], [b], [b], [a, b], [a, b]]) {
    layerData.update([{ layers }], data);
    told.push('|');
  }
  expect(told.join('')).toBe('ab||||a||');
});

test('without a bar the last ones are let go: the same list is news after it', () => {
  const told: number[] = [];
  const layerData = new LayerData();
  const layer: Layer = { update: ({ bars }) => void told.push(bars.length), draw() {} };
  const panes = [{ layers: [layer] }];
  for (const next of [data, data, null, data]) {
    layerData.update(panes, next);
  }
  expect(told).toEqual([3, 3]);
});

describe('told again', () => {
  /** Two layers that write down what they hear. `first` can do something in its `update`. */
  function two(first: () => void = () => {}) {
    const told: string[] = [];
    const clock = { now: 0 };
    const layerData = new LayerData(() => clock.now);
    const layer = (name: string, act = () => {}): Layer => ({
      update({ bars, waited }) {
        told.push(`${name}${bars.length} ${waited}`);
        act();
      },
      draw() {},
    });
    const [a, b] = [layer('a', first), layer('b')];
    const update = () => {
      layerData.update([{ layers: [a, b] }], data);
      return told.splice(0);
    };
    return { a, b, clock, layerData, update };
  }

  test('only these, once, with the bars they had, and nothing has waited', () => {
    const { a, layerData, update, clock } = two();
    expect(update()).toEqual(['a3 0', 'b3 0']);
    layerData.tellAgain([a]);
    clock.now = 50;
    expect([update(), update()]).toEqual([['a3 0'], []]);
  });

  test('one out of update counts for the next one', () => {
    const { a, layerData, update } = two(() => count++ < 2 && layerData.tellAgain([a]));
    let count = 0;
    expect([update(), update(), update(), update()]).toEqual([['a3 0', 'b3 0'], ['a3 0'], ['a3 0'], []]);
  });

  test('with the time of a price of the main symbol that came too', () => {
    const { a, layerData, clock } = two();
    const told: number[] = [];
    const seen: Layer = { update: ({ waited }) => void told.push(waited), draw() {} };
    layerData.update([{ layers: [a, seen] }], data);
    clock.now = 100;
    layerData.changed();
    layerData.tellAgain([a]);
    clock.now = 130;
    layerData.update([{ layers: [a, seen] }], { ...data, bars: generateBars(3) });
    expect(told).toEqual([0, 30]);
  });
});

test('a type hears of the bars like a layer, first', () => {
  const told: string[] = [];
  const layer = (name: string): Layer => ({ update: ({ bars }) => void told.push(`${name}${bars.length}`), draw() {} });
  const type = (name: string) => ({ id: name, name, layer: layer(name) });
  const [a, dots, blocks] = [layer('a'), type('dots'), type('blocks')];
  const layerData = new LayerData();
  for (const pane of [
    { layers: [a], type: dots },
    { layers: [a], type: dots },
    { layers: [a], type: blocks },
  ]) {
    layerData.update([pane], data);
  }
  expect(told.splice(0)).toEqual(['dots3', 'a3', 'blocks3']);
  layerData.update([{ layers: [a], type: blocks }], { ...data, complete: true });
  expect(told).toEqual(['blocks3', 'a3']);
});

test('a layer that writes into its data changes nothing for the next one', () => {
  let seen: unknown;
  const first: Layer = { update: (data) => void Object.assign(data, { bars: [], complete: true }), draw() {} };
  const second: Layer = { update: (data) => void (seen = data), draw() {} };
  new LayerData().update([{ layers: [first, second] }], { ...data });
  expect(seen).toEqual({ ...data, changedFrom: 0, waited: 0 });
});

test('a layer that does not want the data does not stop the next one', () => {
  let seen: unknown;
  new LayerData().update([{ layers: [{ draw() {} }, { update: (data) => void (seen = data), draw() {} }] }], data);
  expect(seen).toEqual({ ...data, changedFrom: 0, waited: 0 });
});

// It would go on with the values of the old symbol, for as long as no new price comes.
for (const isAsync of [false, true]) {
  test(`a layer whose ${isAsync ? 'async' : 'ordinary'} update fails for the format of the page hears of the same bars again, and the others do not`, async () => {
    const chart = new FakeChart();
    let broken = false;
    chart.formatPrice = (price) => {
      if (broken) {
        throw new FormatFailure(new Error('no such currency'), `${price}`);
      }
      return `€${price}`;
    };
    const told: string[] = [];
    chart.host.set([
      fakeModule(
        'plain',
        ({ main }) => void main.addLayer({ update: ({ symbol }) => void told.push(symbol.name), draw() {} }),
      ),
      fakeModule('last', ({ main }) => {
        const write: Layer['update'] = ({ bars, symbol }) => {
          told.push(`last ${symbol.name}`);
          told.push(main.format(bars.length));
        };
        main.addLayer({ update: isAsync ? async (data) => write!(data) : write, draw() {} });
      }),
    ]);
    const layerData = new LayerData();
    const frame = async (current: typeof data) => {
      const update = () => layerData.update(chart.host.panes, current);
      if (broken && !isAsync) {
        expect(update).toThrow(FormatFailure);
      } else {
        update();
      }
      await new Promise((resolve) => setTimeout(resolve)); // a promise that rejects is heard of later
      return told.splice(0);
    };
    expect(await frame(data)).toEqual(['A', 'last A', '€3']);
    broken = true;
    const next = { ...data, bars: generateBars(4), symbol: { ...symbol, name: 'B' } };
    expect(await frame(next)).toEqual(['B', 'last B']);
    // The frame goes on without an async one, which must not fail again in each that follows.
    expect(await frame(next)).toEqual(isAsync ? [] : ['last B']);
    broken = false;
    layerData.retry();
    expect(await frame(next)).toEqual(['last B', '€4']);
    layerData.retry();
    expect(await frame(next)).toEqual([]);
    expect(chart.host.failed).toEqual([]);
  });
}

// The module host hears of a rejected promise first, and the page can answer in there.
for (const draws of [false, true]) {
  test(`an async layer hears of the same bars again when the page sets another format as soon as it hears of the failure${draws ? ', also after a frame in there' : ''}`, async () => {
    const chart = new FakeChart();
    const layerData = new LayerData();
    const frame = () => layerData.update(chart.host.panes, data);
    chart.formatPrice = (price) => {
      throw new FormatFailure(new Error('no such currency'), `${price}`);
    };
    chart.formatFailed = () => {
      chart.formatPrice = (price) => `€${price}`;
      layerData.retry();
      if (draws) {
        frame();
      }
    };
    const told: string[] = [];
    chart.host.set([
      fakeModule('last', ({ main }) => {
        main.addLayer({ update: async ({ bars }) => void told.push(main.format(bars.length)), draw() {} });
      }),
    ]);
    for (let i = 0; i < 3; i++) {
      frame();
      await new Promise((resolve) => setTimeout(resolve));
    }
    expect(told).toEqual(['€3']);
  });
}

describe('how long a change has waited', () => {
  let now = 0;
  const waits: number[] = [];
  const layer: Layer = { update: ({ waited }) => void waits.push(waited), draw() {} };
  const told = (layerData: LayerData, change: Partial<typeof data> = {}, layers = [layer]) => {
    layerData.update([{ layers }], { ...data, ...change });
    return waits.splice(0);
  };
  const changedAt = (layerData: LayerData, ...times: number[]) => {
    for (now of times) {
      layerData.changed();
    }
  };

  test('since the first change', () => {
    const layerData = new LayerData(() => now);
    changedAt(layerData, 100, 180);
    now = 200;
    expect(told(layerData, { bars: generateBars(4) })).toEqual([100]);
    changedAt(layerData, 300);
    now = 316;
    expect(told(layerData, { bars: generateBars(5) })).toEqual([16]);
  });

  test('a frame that ends early does not end it', () => {
    const layerData = new LayerData(() => now);
    changedAt(layerData, 0);
    now = 50;
    const broken: Layer = {
      update: () => {
        throw new Error('boom');
      },
      draw() {},
    };
    expect(() => told(layerData, {}, [broken, layer])).toThrow('boom');
    now = 80;
    expect(told(layerData)).toEqual([80]);
  });

  test('one that comes later hears of the same bars with 0, and so does complete alone', () => {
    const layerData = new LayerData(() => now);
    changedAt(layerData, 0);
    now = 50;
    expect(told(layerData)).toEqual([50]);
    now = 90;
    expect(told(layerData, {}, [layer, { ...layer }])).toEqual([0]);
    expect(told(layerData, { complete: true })).toEqual([0]);
  });

  test('a price that a layer brings while they are told waits for the next frame', () => {
    let time = 0;
    const waits: number[] = [];
    const layerData = new LayerData(() => time);
    let prices = 1;
    const live: Layer = { update: () => void (prices-- > 0 && layerData.changed()), draw() {} };
    const last: Layer = { update: ({ waited }) => void waits.push(waited), draw() {} };
    layerData.changed();
    time = 5;
    layerData.update([{ layers: [live, last] }], data);
    time = 60_005;
    layerData.update([{ layers: [live, last] }], { ...data, bars: generateBars(4) });
    layerData.update([{ layers: [live, last] }], { ...data, bars: generateBars(5) });
    expect(waits).toEqual([5, 60_000, 0]);
  });

  test('with the time that the layers before it took', () => {
    const layerData = new LayerData(() => now);
    changedAt(layerData, 0);
    const slow: Layer = { update: () => void (now += 1500), draw() {} };
    expect(told(layerData, {}, [slow, layer])).toEqual([1500]);
  });

  test('what was cleared has not waited', () => {
    const layerData = new LayerData(() => now);
    changedAt(layerData, 0);
    layerData.cleared();
    changedAt(layerData, 500);
    now = 510;
    expect(told(layerData)).toEqual([10]);
  });
});

describe('which bars are the ones of before', () => {
  const told: string[] = [];
  const layer = (name: string, act = () => {}): Layer => ({
    update({ bars, changedFrom }) {
      told.push(`${name}${bars.length} ${changedFrom}`);
      act();
    },
    draw() {},
  });
  const frame = (layerData: LayerData, layers: Layer[], count: number, changedFrom: number) => {
    // The same list for the same count, as a snapshot gives it.
    layerData.update([{ layers }], { ...data, bars: (lists[count] ??= generateBars(count)), changedFrom });
    return told.splice(0);
  };
  const lists: Record<number, ReturnType<typeof generateBars>> = {};

  test('only a layer that has heard of the last change knows them', () => {
    const [a, b] = [layer('a'), layer('b')];
    const layerData = new LayerData();
    expect(frame(layerData, [a], 3, 2)).toEqual(['a3 0']);
    expect(frame(layerData, [a, b], 4, 2)).toEqual(['a4 2', 'b4 0']);
    expect(frame(layerData, [a], 5, 3)).toEqual(['a5 3']);
    // b was not there for one change.
    expect(frame(layerData, [a, b], 6, 4)).toEqual(['a6 4', 'b6 0']);
    layerData.cleared();
    expect(frame(layerData, [a, b], 7, 5)).toEqual(['a7 0', 'b7 0']);
  });

  test('not one that hears of the same bars once more, also when a price has come too', () => {
    const [a, b] = [layer('a'), layer('b')];
    const layerData = new LayerData();
    for (const count of [3, 4]) {
      frame(layerData, [a, b], count, 2);
    }
    layerData.tellAgain([a]);
    expect(frame(layerData, [a, b], 4, 2)).toEqual(['a4 0']);
    layerData.tellAgain([a]);
    expect(frame(layerData, [a, b], 5, 3)).toEqual(['a5 0', 'b5 3']);
  });

  test('not one that has failed, with the same bars and with the next ones', async () => {
    let fails = true;
    const broken = layer('a', () => {
      if (fails) {
        throw new Error('halfway');
      }
    });
    const layerData = new LayerData();
    fails = false;
    frame(layerData, [broken], 3, 2);
    fails = true;
    expect(() => frame(layerData, [broken], 4, 3)).toThrow('halfway');
    expect(told.splice(0)).toEqual(['a4 3']);
    expect(() => frame(layerData, [broken], 4, 3)).toThrow('halfway');
    fails = false;
    expect(told.splice(0)).toEqual(['a4 0']);
    expect(frame(layerData, [broken], 5, 4)).toEqual(['a5 0']);

    const later: Layer = {
      update: async ({ changedFrom }) => {
        told.push(`later ${changedFrom}`);
        if (fails) {
          throw new Error('later');
        }
      },
      draw() {},
    };
    frame(layerData, [later], 6, 5);
    fails = true;
    expect(frame(layerData, [later], 7, 6)).toEqual(['later 6']);
    await new Promise((resolve) => setTimeout(resolve));
    expect(frame(layerData, [later], 8, 7)).toEqual(['later 0']);
    await new Promise((resolve) => setTimeout(resolve));
  });
});

test('a layer that was taken off when its turn came, and is put on again, does not know which bars have changed', () => {
  const chart = new FakeChart();
  const told: string[] = [];
  let act = () => {};
  let putOn = () => {};
  chart.host.set([
    fakeModule('two', ({ main }) => {
      const second: Layer = {
        update: ({ bars, changedFrom }) => void told.push(`${bars.length} ${changedFrom}`),
        draw() {},
      };
      main.addLayer({ update: () => act(), draw() {} });
      let takeOff = main.addLayer(second);
      putOn = () => void (takeOff = main.addLayer(second));
      act = () => {
        if (told.length === 2) {
          takeOff();
        }
      };
    }),
  ]);
  const layerData = new LayerData();
  for (const count of [3, 4, 5]) {
    layerData.update(chart.host.panes, { ...data, bars: generateBars(count), changedFrom: count - 2 });
  }
  act = () => {};
  putOn();
  for (const count of [6, 7]) {
    layerData.update(chart.host.panes, { ...data, bars: generateBars(count), changedFrom: count - 2 });
  }
  expect(told).toEqual(['3 0', '4 2', '6 0', '7 5']);
});
