import { expect, test } from 'vitest';
import type { Layer, ModuleChart, OtherSymbol } from '../../../src/module-types.ts';
import { otherSymbols } from '../../../src/other-symbols.ts';
import type { AttachedModule } from '../../../src/host/attached-module.ts';
import { FakeChart, fakeModule, labels, row } from '../../helpers/fake-module.ts';

const loads = (name: string, ...symbols: string[]) =>
  fakeModule(name, (chart) => {
    for (const symbol of symbols) chart.loadSymbol(otherSymbols, symbol);
  });

test('the module leaves: its symbols are removed before its cleanup, those of others stay', () => {
  const chart = new FakeChart();
  const [a, b] = [loads('a', 'SPX', 'NDX'), loads('b', 'DAX')];
  a.cleanup.mockImplementation(() => void chart.log.push('cleanup'));
  chart.host.set([a, b]);
  chart.log.length = 0;
  chart.host.set([b]);
  expect(chart.log).toEqual(['remove SPX', 'remove NDX', 'cleanup']);
});

test('one that is removed is forgotten: whoever loads one after the other holds only the last', () => {
  const chart = new FakeChart();
  const module = loads('a');
  chart.host.set([module]);
  for (const symbol of ['SPX', 'NDX', 'DAX']) module.charts[0]!.loadSymbol(otherSymbols, symbol).remove();
  const { open, unwatch } = chart.loaded[0]!.owner as AttachedModule;
  expect([open.size, unwatch.length]).toEqual([0, 0]);
  chart.host.set([]);
  expect(chart.log.filter((call) => call.startsWith('remove'))).toEqual(['remove SPX', 'remove NDX', 'remove DAX']);
});

test('they are removed too when attach or a layer throws', () => {
  const chart = new FakeChart();
  const broken = fakeModule('attach', (own) => {
    own.loadSymbol(otherSymbols, 'SPX');
    throw new Error('no');
  });
  const draws = fakeModule('draw', (own) => {
    own.loadSymbol(otherSymbols, 'NDX');
    own.main.addLayer(
      row('x', {
        draw: () => {
          throw new Error('no');
        },
      }),
    );
  });
  chart.host.set([broken, draws]);
  expect(chart.log).toEqual(['load SPX', 'remove SPX', 'load NDX']);
  chart.frame();
  expect(chart.log.at(-1)).toBe('remove NDX');
});

test('after it has left it gets a symbol that asks for nothing, and the chart is not asked', () => {
  const chart = new FakeChart();
  const module = loads('a');
  chart.host.set([module]);
  chart.host.set([]);
  const symbol = module.charts[0]!.loadSymbol(otherSymbols, 'SPX');
  expect(chart.log).toEqual([]);
  expect(symbol).toMatchObject({
    status: 'loading',
    bars: [],
    live: false,
    missing: 'loading',
    info: null,
    message: null,
  });
  symbol.reload();
  symbol.remove();
  expect([symbol.status, symbol.format(1.5)]).toEqual(['loading', '1.5']);
  expect(module.charts[0]!.datafeed()).toBe(chart.feed);
});

test('a module that leaves while its symbol is loaded', () => {
  const chart = new FakeChart();
  const { loadSymbol } = chart;
  chart.loadSymbol = (...args) => {
    const symbol = loadSymbol.apply(chart, args);
    chart.host.set([]);
    return symbol;
  };
  let later!: ModuleChart;
  chart.host.set([fakeModule('a', (own) => void (later = own))]);
  later.loadSymbol(otherSymbols, 'SPX');
  expect(chart.log).toEqual(['load SPX', 'remove SPX']);
});

test('the owner has the layers of all its panes, and none that was taken back', () => {
  const chart = new FakeChart();
  let gone!: () => void;
  const module = fakeModule('a', (own) => {
    own.loadSymbol(otherSymbols, 'SPX');
    own.main.addLayer(row('main'));
    gone = own.main.addLayer(row('gone'));
    own.addPane().addLayer(row('own'));
  });
  chart.host.set([module, fakeModule('b', (own) => void own.main.addLayer(row('other')))]);
  gone();
  const [{ owner }] = chart.loaded as [(typeof chart.loaded)[0]];
  expect([owner.name, owner.layers().map((layer) => layer.legend!(0)!.label)]).toEqual(['a', ['main', 'own']]);
  expect(labels(chart.host)).toEqual([['main', 'other'], ['own']]);
});

test('what is no symbol, no datafeed or not ours throws in the module, which goes on if it catches that', () => {
  const chart = new FakeChart();
  const thrown: unknown[] = [];
  const attempt = (run: () => OtherSymbol) => {
    try {
      run();
    } catch (error) {
      thrown.push(String(error));
    }
  };
  const module = fakeModule('a', ({ loadSymbol }) => {
    attempt(() => loadSymbol(otherSymbols, ''));
    attempt(() => loadSymbol(otherSymbols, 5 as never));
    attempt(() => loadSymbol(otherSymbols, 'SPX', { getBars() {} } as never));
    attempt(() => loadSymbol('SPX' as never, 'SPX'));
  });
  chart.host.set([module]);
  expect(thrown).toEqual([
    'TypeError: "symbol" has to be a text that is not empty',
    'TypeError: "symbol" has to be a text that is not empty',
    'TypeError: "datafeed" has to be an object with resolveSymbol, getBars and subscribeBars',
    'TypeError: loadSymbol needs `otherSymbols` of @candlespan/core/other-symbols',
  ]);
  expect([chart.errors, chart.log]).toEqual([[], []]);
});

test('a layer with `other` becomes the one of the chart, one without it stays as it is', () => {
  const chart = new FakeChart();
  const asked: Layer['other'][] = [];
  chart.otherLayer = (layer, other) => {
    asked.push(other);
    return { other, draw: () => layer.draw(...([] as unknown as Parameters<Layer['draw']>)) };
  };
  const prices = { symbol: {} as OtherSymbol, price: () => 1 };
  chart.host.set([
    fakeModule('a', ({ main }) => {
      main.addLayer({ draw() {}, other: prices });
      main.addLayer({ draw() {} });
    }),
  ]);
  expect(asked).toEqual([prices]);
  expect(chart.host.panes[0]!.layers.map(({ other }) => other)).toEqual([prices, undefined]);
});

test('an `other` that throws takes only its module away', () => {
  const chart = new FakeChart();
  const broken = fakeModule('a', ({ main }) => {
    main.addLayer({
      draw() {},
      get other(): never {
        throw new Error('no other');
      },
    });
  });
  chart.host.set([broken, fakeModule('b', ({ main }) => void main.addLayer({ draw() {} }))]);
  expect(chart.errors.map(({ code, message }) => `${code} ${message}`)).toEqual([
    'module-failed Module "a" failed: no other',
  ]);
  expect(chart.host.panes[0]!.layers).toHaveLength(1);
});

test('a chart that cannot draw gives the empty symbol, which all share', () => {
  const chart = new FakeChart();
  chart.loadSymbol = (rules) => rules.none;
  const module = loads('a');
  chart.host.set([module]);
  const symbol = module.charts[0]!.loadSymbol(otherSymbols, 'SPX');
  expect(symbol).toMatchObject({ status: 'loading', bars: [], live: false });
  symbol.remove();
  chart.host.set([]);
  expect(chart.errors).toEqual([]);
});
