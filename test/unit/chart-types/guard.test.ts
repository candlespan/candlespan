import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { defineChartType, type TypeLayer } from '../../../src/chart-types/define.ts';
import { guardType } from '../../../src/chart-types/guard.ts';
import type { Frame, Layer, LegendRow, Painter } from '../../../src/module-types.ts';
import { translate } from '../../../src/text.ts';
import { element } from '../../helpers/fake-module.ts';

// A promise that nobody follows would be a failure that nobody hears of.
const unhandled: unknown[] = [];
const keep = (reason: unknown) => void unhandled.push(reason);
beforeEach(() => void process.on('unhandledRejection', keep));
afterEach(() => {
  process.off('unhandledRejection', keep);
  expect(unhandled.splice(0)).toEqual([]);
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

const boom = new Error('boom');
const fail = (): never => {
  throw boom;
};
const reject = async (): Promise<never> => {
  await null;
  throw boom;
};
const failure = new Error('Chart type "acme/dots" failed: boom', { cause: boom });

const polish = (english: string) => translate({ texts: { Dots: 'Kropki' } }, english);
const [painter, frame] = [{} as Painter, {} as Frame];
const data = {
  bars: [],
  symbol: { id: 'A', name: 'A', tickSize: 1, timezone: 'UTC', intervals: [] },
  complete: true,
  interval: '1D',
  waited: 0,
} as const;

function guarded(layer: () => unknown) {
  const failed = vi.fn<(error: Error) => void>();
  const type = defineChartType({ id: 'acme/dots', name: 'Dots', layer: layer as () => TypeLayer });
  return { failed, layer: guardType(type, { color: undefined, lineWidth: 2, level: null }, polish, failed) };
}

const buttonRow = (run: () => void): LegendRow => ({
  label: 'Dots',
  values: [],
  actions: [{ icon: 'remove', label: 'Remove', run }],
});
const press = (layer: Layer) => layer.legend!(0)!.actions![0]!.run(element('button'));

const calls: Record<string, (layer: Layer) => unknown> = {
  update: (layer) => layer.update!(data),
  range: (layer) => layer.range!(0, 1),
  draw: (layer) => layer.draw(painter, frame),
  legend: (layer) => layer.legend!(0),
  history: (layer) => layer.history,
};

test('each function that throws fails the type once', () => {
  const none = guarded(fail);
  expect(none.layer).toBe(null);
  expect(none.failed.mock.calls).toEqual([[failure]]);
  const layers: [Partial<TypeLayer>, (layer: Layer) => unknown][] = [
    [{ update: fail }, calls.update!],
    [{ range: fail }, calls.range!],
    [{ draw: fail }, calls.draw!],
    [{ legend: fail }, calls.legend!],
    [
      {
        get history() {
          return fail();
        },
      },
      calls.history!,
    ],
    [{ legend: () => buttonRow(fail) }, press],
  ];
  for (const [own, call] of layers) {
    const { layer, failed } = guarded(() =>
      Object.defineProperties({ draw() {} }, Object.getOwnPropertyDescriptors(own)),
    );
    expect(failed).not.toHaveBeenCalled();
    call(layer!);
    expect(failed.mock.calls).toEqual([[failure]]);
    for (const again of Object.values(calls)) {
      again(layer!);
    }
    expect(failed).toHaveBeenCalledTimes(1);
  }
});

test('an async layer(), a layer without draw, and a draw that rejects later fail it', async () => {
  const wrong = new TypeError('layer() has to return an object with a function draw');
  const noLayer = new Error(`Chart type "acme/dots" failed: ${wrong.message}`, { cause: wrong });
  for (const each of [
    async () => ({ draw() {} }),
    reject,
    () => ({}),
    () => ({ draw: 5 }),
    () => null,
    () => undefined,
    () => 5,
  ]) {
    const { layer, failed } = guarded(each);
    expect(layer).toBe(null);
    await settle();
    expect(failed.mock.calls).toEqual([[noLayer]]);
  }
  for (const [own, call] of [
    [{ draw: reject }, calls.draw!],
    [{ draw() {}, update: reject }, calls.update!],
    [{ draw() {}, legend: () => buttonRow(reject) }, press],
  ] as const) {
    const { layer, failed } = guarded(() => own);
    // Not the promise itself: the chart would take its failure for one of the module.
    expect([call(layer!), call(layer!)]).toEqual([undefined, undefined]);
    expect(failed).not.toHaveBeenCalled();
    await settle();
    expect(failed.mock.calls).toEqual([[failure]]);
  }
});

test('a row without values, a range whose min throws when it is read', () => {
  const values = [{ text: Object.create(null), color: 'red' }];
  const rows = [
    { label: 'Dots' },
    { label: 'Dots', values: [null] },
    { label: 'Dots', values },
    { values: [] },
    { label: 'Dots', values: [], actions: 5 },
  ];
  for (const row of rows) {
    const { layer, failed } = guarded(() => ({ draw() {}, legend: () => row }));
    expect(layer!.legend!(0)).toBe(null);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed.mock.calls[0]![0].message).toMatch(/^Chart type "acme\/dots" failed: /);
  }
  const range = {
    get min() {
      return fail();
    },
    max: 2,
  };
  const { layer, failed } = guarded(() => ({ draw() {}, range: () => range }));
  expect(layer!.range!(0, 1)).toBe(null);
  expect(failed.mock.calls).toEqual([[failure]]);
});

test('after a failure nothing of the type is called any more', () => {
  const [draw, update, run] = [vi.fn(fail), vi.fn(), vi.fn()];
  const own = { draw, update, range: () => ({ min: 1, max: 2 }), legend: () => buttonRow(run), history: 64 };
  const { layer, failed } = guarded(() => own);
  const { actions } = layer!.legend!(0)!;
  layer!.draw(painter, frame);
  expect(draw).toHaveBeenCalledTimes(1);
  for (const call of Object.values(calls)) {
    call(layer!);
  }
  actions![0]!.run(element('button'));
  expect([draw.mock.calls.length, update.mock.calls.length, run.mock.calls.length]).toEqual([1, 0, 0]);
  expect([layer!.range!(0, 1), layer!.legend!(0), layer!.history]).toEqual([null, null, 0]);
  expect(failed).toHaveBeenCalledTimes(1);
});

test('each layer tells its own `failed`', async () => {
  const draw = vi.fn().mockImplementationOnce(reject);
  const type = defineChartType({ id: 'acme/dots', name: 'Dots', layer: () => ({ draw }) });
  const failed = [vi.fn(), vi.fn()] as const;
  const [first, second] = failed.map((each) =>
    guardType(type, { color: undefined, lineWidth: 2, level: null }, polish, each)!,
  );
  first!.draw(painter, frame);
  second!.draw(painter, frame);
  await settle();
  expect(failed[0].mock.calls).toEqual([[failure]]);
  expect(failed[1]).not.toHaveBeenCalled();
  second!.draw(painter, frame);
  first!.draw(painter, frame);
  expect(draw).toHaveBeenCalledTimes(3);
});

test('what is right goes through unchanged', async () => {
  const seen: unknown[] = [];
  const run = vi.fn();
  const row: LegendRow = {
    key: 'a',
    always: true,
    label: 'Dots',
    values: [{ text: 'Dots', color: 'red' }],
    actions: [{ icon: 'settings', label: 'Settings', run }],
  };
  // An instance, so that every function needs its `this`.
  class Dots implements TypeLayer {
    readonly order = 'below';
    readonly history = 64;
    readonly #seen = seen;
    update(...given: unknown[]) {
      this.#seen.push(given);
    }
    range(...given: unknown[]) {
      this.#seen.push(given);
      return { min: 1, max: 2 };
    }
    async draw(...given: unknown[]) {
      this.#seen.push(given);
    }
    legend(...given: unknown[]) {
      this.#seen.push(given);
      return row;
    }
  }
  const { layer, failed } = guarded((...given: unknown[]) => (seen.push(given), new Dots()));
  expect(Object.isFrozen((seen[0] as object[])[0])).toBe(true);
  layer!.update!(data);
  expect(layer!.range!(3, 5)).toEqual({ min: 1, max: 2 });
  layer!.draw(painter, frame);
  const legend = layer!.legend!(4)!;
  expect(legend).toEqual({
    ...row,
    label: 'Kropki',
    actions: [{ icon: 'settings', label: 'Settings', run: expect.any(Function) }],
  });
  const button = element('button');
  legend.actions![0]!.run(button);
  expect(run.mock.calls).toEqual([[button]]);
  expect(layer!.history).toBe(64);
  // A type stands where the candles stand.
  expect('order' in layer!).toBe(false);
  expect(seen).toEqual([[{ color: undefined, lineWidth: 2, level: null }], [data], [3, 5], [painter, frame], [4]]);
  await settle();
  expect(failed).not.toHaveBeenCalled();

  const { layer: small, failed: none } = guarded(() => ({ draw() {} }));
  small!.update!(data);
  expect([small!.range!(0, 1), small!.legend!(0), small!.history]).toEqual([null, null, 0]);
  expect(guarded(() => ({ draw() {}, range: () => null, legend: () => null })).layer!.legend!(0)).toBe(null);
  const plain = guarded(() => ({ draw() {}, legend: () => ({ label: 'Dots', values: [] }) })).layer!;
  expect(plain.legend!(0)).toEqual({ label: 'Kropki', values: [] });
  expect(none).not.toHaveBeenCalled();
});
