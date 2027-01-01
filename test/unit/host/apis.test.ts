import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { AnyModule, ModuleChart } from '../../../src/module-types.ts';
import { ChartError } from '../../../src/types.ts';
import { counter, type Counter } from '../../helpers/counter.ts';
import { FakeChart, fakeModule, fullModule, labels, lazy, row, themeOf } from '../../helpers/fake-module.ts';

const log = vi.spyOn(console, 'error');
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterEach(() => expect(log).not.toHaveBeenCalled());

const boom = new Error('boom');
const fail = (): never => {
  throw boom;
};

const counterOf = ({ host }: FakeChart, name = 'counter') => host.apis[name] as Counter;

/** What a promise gives without waiting for anything else, or 'waiting'. */
function standing(promise: Promise<unknown>): Promise<unknown> {
  const later = new Promise((resolve) => setTimeout(resolve, 0, 'waiting'));
  return Promise.race([promise, later]);
}

test('an API is there after set, under the name of its module, and gone after the module left', () => {
  const chart = new FakeChart();
  const { host } = chart;
  const module = counter();
  host.set([fakeModule('theme'), module]);
  expect(Object.keys(host.apis)).toEqual(['counter']);
  expect(counterOf(chart).add(5)).toBe(1);
  expect(module.seen.calls).toEqual([5]);
  host.set([]);
  expect(Object.keys(host.apis)).toEqual([]);
  expect(module.seen.cleaned).toBe(1);
});

test('somebody who keeps the list of APIs sees modules come and go in it', async () => {
  const chart = new FakeChart();
  const { apis } = chart.host;
  const late = lazy();
  chart.host.set([late.entry]);
  expect(apis.counter).toBeUndefined();
  await late.arrive(counter());
  expect(apis.counter).toBeDefined();
  chart.host.set([]);
  expect(apis.counter).toBeUndefined();
});

test('names that every object has are names like others', () => {
  const chart = new FakeChart();
  expect(chart.host.apis.constructor).toBeUndefined();
  chart.host.set([counter('constructor'), counter('__proto__')]);
  expect(chart.host.failed).toEqual([]);
  expect(Object.keys(chart.host.apis)).toEqual(['constructor', '__proto__']);
});

test('a lazy one is undefined before it arrives and after its loading failed', async () => {
  const chart = new FakeChart();
  const [good, bad] = [lazy(), lazy()];
  chart.host.set([good.entry, bad.entry]);
  expect(Object.keys(chart.host.apis)).toEqual([]);
  await good.arrive(counter());
  await bad.fail(boom);
  expect(Object.keys(chart.host.apis)).toEqual(['counter']);
});

test('a module that fails takes its API with it, also when it fails later', () => {
  const chart = new FakeChart();
  const module = counter('counter', ({ main }) => void main.addLayer(row('bad', { draw: fail })));
  chart.host.set([module]);
  const kept = counterOf(chart);
  chart.frame();
  expect(chart.host.apis.counter).toBeUndefined();
  expect(kept.add(1)).toBeUndefined();
  expect(module.seen.calls).toEqual([]);
  expect(module.seen.cleaned).toBe(1);
});

test('one that fails or leaves while it attaches never has an API', () => {
  const chart = new FakeChart();
  const failing = counter('failing', ({ watch }) => watch(fail));
  const leaving = counter('leaving', () => chart.host.set([]));
  chart.host.set([failing]);
  expect(chart.host.failed).toEqual(['failing']);
  chart.host.set([leaving]);
  expect(Object.keys(chart.host.apis)).toEqual([]);
  expect([failing.seen.cleaned, leaving.seen.cleaned]).toEqual([1, 1]);
});

test('the same object while the module stays, another one after a new module took its place', () => {
  const chart = new FakeChart();
  const module = counter();
  chart.host.set([module]);
  const first = counterOf(chart);
  const { add } = first;
  chart.host.set([fullModule('b'), module]);
  expect(counterOf(chart)).toBe(first);
  expect(counterOf(chart).add).toBe(add);
  chart.host.set([counter()]);
  expect(counterOf(chart)).not.toBe(first);
  expect(chart.host.failed).toEqual([]);
});

test('one module object on two charts has an API for each', () => {
  const [one, two] = [new FakeChart(), new FakeChart()];
  const module = counter();
  one.host.set([module]);
  two.host.set([module]);
  const kept = counterOf(one);
  one.host.set([]);
  expect(kept.add(1)).toBeUndefined();
  expect(counterOf(two).add(2)).toBe(1);
  expect(module.seen.calls).toEqual([2]);
});

test('a kept API does nothing after its module left, and none does after destroy', () => {
  const chart = new FakeChart();
  const [a, b] = [counter('a'), counter('b')];
  chart.host.set([a, b]);
  const [keptA, keptB] = [counterOf(chart, 'a'), counterOf(chart, 'b')];
  const { add } = keptA;
  chart.host.set([b]);
  expect([keptA.add(1), add(1), keptB.add(2)]).toEqual([undefined, undefined, 1]);
  chart.host.destroy();
  expect(keptB.add(3)).toBeUndefined();
  expect([a.seen.calls, b.seen.calls]).toEqual([[], [2]]);
  expect(chart.host.apis.b).toBeUndefined();
});

test('an API does nothing any more while the cleanup of its module runs', () => {
  const chart = new FakeChart();
  const add = vi.fn();
  const cleanup = vi.fn(() => void kept.add(1));
  chart.host.set([{ name: 'counter', attach: () => ({ api: { add }, cleanup }) }]);
  const kept = counterOf(chart);
  chart.host.set([]);
  expect(cleanup).toHaveBeenCalledTimes(1);
  expect(add).not.toHaveBeenCalled();
});

test('an API call that throws reaches the caller, and the module stays', () => {
  const chart = new FakeChart();
  const attach: AnyModule['attach'] = ({ main }) => {
    main.addLayer(row('picky'));
    return { api: { add: fail } };
  };
  chart.host.set([{ name: 'picky', attach }]);
  expect(() => counterOf(chart, 'picky').add(1)).toThrow(boom);
  expect(labels(chart.host)).toEqual([['picky']]);
  expect(chart.host.failed).toEqual([]);
  expect(chart.errors).toEqual([]);
});

test('the page cannot change the list of APIs, so what it tries breaks nothing', () => {
  const chart = new FakeChart();
  const apis = chart.host.apis as Record<string, unknown>;
  expect(() => Object.freeze(apis)).toThrow(TypeError);
  expect(() => (apis.counter = 'mine')).toThrow(TypeError);
  expect(() => Object.setPrototypeOf(apis, { counter: 'mine' })).toThrow(TypeError);
  const module = counter();
  chart.host.set([module]);
  expect(chart.host.failed).toEqual([]);
  expect(() => delete apis.counter).toThrow(TypeError);
  expect(() => (apis.counter = 'mine')).toThrow(TypeError);
  expect(counterOf(chart).add(1)).toBe(1);
  chart.host.set([]);
  expect(module.seen.cleaned).toBe(1);
  expect(chart.host.apis).toBe(apis);
  expect(Object.keys(apis)).toEqual([]);
});

test('a module with an API cannot have the name "then", which would keep ready() waiting forever', async () => {
  const chart = new FakeChart();
  chart.host.set([{ name: 'then', attach: () => ({ api: () => {} }) }, counter()]);
  await expect(chart.host.ready()).rejects.toMatchObject({
    message:
      'Module "then" failed: promises give this name a meaning of their own, so a module with an API cannot have it',
  });
  expect(Object.keys(chart.host.apis)).toEqual(['counter']);
  chart.host.set([fakeModule('then')]);
  expect(chart.host.failed).toEqual([]);
});

test('an attach that returns a promise is a failure of the module, and what the promise gives is in the console', async () => {
  const chart = new FakeChart();
  const asyncModule = (name: string, end: () => void) => ({
    name,
    attach: (async ({ main }: ModuleChart) => {
      main.addLayer(row(name));
      await null;
      end();
    }) as unknown as AnyModule['attach'],
  });
  chart.host.set([asyncModule('good', () => {}), asyncModule('bad', fail)]);
  expect(chart.host.failed).toEqual(['good', 'bad']);
  expect(labels(chart.host)).toEqual([[]]);
  expect(chart.errors[0]).toMatchObject({
    message:
      'Module "good" failed: attach cannot be async. To load something first, list a function that loads the module',
    cause: expect.any(TypeError),
  });
  await new Promise((resolve) => setTimeout(resolve));
  expect(chart.errors).toHaveLength(2);
  // Another kind of promise than the global one, as in a page with zone.js.
  chart.host.set([{ name: 'other', attach: (() => ({ then() {} })) as unknown as AnyModule['attach'] }]);
  expect(chart.host.failed).toEqual(['other']);
  expect(log.mock.calls.splice(0)).toEqual([[expect.stringContaining('"bad"'), boom]]);
});

test('a cleanup next to an API keeps its `this`, and one that throws is reported', () => {
  const chart = new FakeChart();
  const seen: unknown[] = [];
  const result = {
    api: {},
    cleanup() {
      seen.push(this);
      fail();
    },
  };
  chart.host.set([{ name: 'a', attach: () => result }]);
  chart.host.set([]);
  expect(seen).toEqual([result]);
  expect(chart.errors).toMatchObject([{ message: 'Module "a" failed: boom', cause: boom }]);
});

test('two modules with one name and an API: the later one fails, the first keeps working', () => {
  const chart = new FakeChart();
  const [first, second] = [counter(), counter('counter', ({ main }) => void main.addLayer(row('second')))];
  chart.host.set([first, second]);
  expect(chart.errors.map(({ code, message }) => `${code} ${message}`)).toEqual([
    'module-failed Module "counter" failed: another module with this name has an API too',
  ]);
  expect(chart.host.failed).toEqual(['counter']);
  expect(labels(chart.host)).toEqual([[]]);
  expect(second.seen.cleaned).toBe(1);
  expect(counterOf(chart).add(1)).toBe(1);
  expect(first.seen.calls).toEqual([1]);
  // The failed one leaving takes nothing away from the first.
  chart.host.set([first]);
  expect(counterOf(chart).add(1)).toBe(2);
});

test('two modules with one name, of which one or none has an API, are fine', () => {
  const chart = new FakeChart();
  chart.host.set([fakeModule('counter'), counter(), fakeModule('counter')]);
  expect(chart.host.failed).toEqual([]);
  chart.host.set([fakeModule('counter')]);
  expect(chart.host.apis.counter).toBeUndefined();
});

test('ready: resolves at once without lazy entries, with the APIs there are', async () => {
  const chart = new FakeChart();
  expect(await chart.host.ready()).toEqual({});
  chart.host.set([fakeModule('theme'), counter()]);
  const apis = await standing(chart.host.ready());
  expect(Object.keys(apis as object)).toEqual(['counter']);
  expect((apis as { counter: Counter }).counter).toBe(counterOf(chart));
  // It is no view of the list: what it gave stays callable.
  chart.host.set([]);
  expect((apis as { counter: Counter }).counter.add(1)).toBeUndefined();
});

test('ready: one that is not there is an error with its name and not undefined, also in a destructuring', async () => {
  const chart = new FakeChart();
  chart.host.set([fakeModule('theme'), counter()]);
  const apis = (await chart.host.ready()) as Record<string, Counter>;
  const { counter: own } = apis;
  expect(own!.add(1)).toBe(1);
  expect(() => apis.volume).toThrow(
    'ready() has no "volume": the chart has no module of this name with an API. For one that can be missing read `chart.modules.volume`',
  );
  expect(() => apis.theme).toThrow(TypeError);
  chart.host.set([]);
  const later = (await chart.host.ready()) as Record<string, Counter>;
  expect(() => later.counter).toThrow('ready() has no "counter"');
  // What looks through it, and what a language or a framework asks every object for.
  expect(['counter' in later, Object.keys(later), { ...apis }.counter === own, JSON.stringify(later)]).toEqual([
    false,
    [],
    true,
    '{}',
  ]);
  expect([later.then, later.__v_isRef, String(later)]).toEqual([undefined, undefined, '[object Object]']);
});

test('ready: resolves after the last lazy one', async () => {
  const chart = new FakeChart();
  const [a, b] = [lazy(), lazy()];
  chart.host.set([a.entry, counter('direct'), b.entry]);
  const all = [chart.host.ready(), chart.host.ready()];
  await b.arrive(counter('b'));
  expect(await standing(all[0]!)).toBe('waiting');
  await a.arrive(counter('a'));
  for (const ready of all) {
    expect(Object.keys((await ready) as object).sort()).toEqual(['a', 'b', 'direct']);
  }
});

test('ready: a list that changes meanwhile counts as it is now', async () => {
  const chart = new FakeChart();
  const [a, b] = [lazy(), lazy()];
  chart.host.set([a.entry]);
  const ready = chart.host.ready();
  chart.host.set([a.entry, b.entry]);
  await a.arrive(counter('a'));
  expect(await standing(ready)).toBe('waiting');
  chart.host.set([a.entry]);
  const apis = await ready;
  expect(Object.keys(apis)).toEqual(['a']);
  expect(apis.a).toBe(chart.host.apis.a);
});

test('ready: asked for by a module that is being attached, it waits for the whole list', async () => {
  const chart = new FakeChart();
  let ready!: Promise<object>;
  const asking = (name: string) => counter(name, () => void (ready = chart.host.ready()));
  chart.host.set([asking('first'), counter()]);
  expect(Object.keys(await ready)).toEqual(['first', 'counter']);
  chart.host.set([asking('only')]);
  expect(Object.keys(await ready)).toEqual(['only']);
});

test('ready: rejects with the error of the first module that failed, before or after the call', async () => {
  const chart = new FakeChart();
  const [a, b, c] = [lazy(), lazy(), lazy()];
  chart.host.set([a.entry, b.entry, c.entry, counter()]);
  const before = chart.host.ready();
  await Promise.all([expect(before).rejects.toBeInstanceOf(ChartError), b.fail(boom)]);
  await a.fail(new Error('second'));
  const [first] = chart.errors;
  expect(first).toMatchObject({ code: 'module-failed', cause: boom });
  await expect(before).rejects.toBe(first);
  await expect(chart.host.ready()).rejects.toBe(first);
  expect(counterOf(chart).add(1)).toBe(1);
  // It has left the list, so the next one counts, and then none.
  chart.host.set([a.entry, c.entry]);
  await expect(chart.host.ready()).rejects.toBe(chart.errors[1]);
  chart.host.set([c.entry]);
  const after = chart.host.ready();
  await c.arrive(counter('c'));
  expect(Object.keys(await after)).toEqual(['c']);
});

test('ready: rejects for a module that attached first and failed later', async () => {
  const chart = new FakeChart();
  const late = lazy();
  chart.host.set([fakeModule('bad', ({ main }) => void main.addLayer(row('bad', { draw: fail }))), late.entry]);
  const ready = expect(chart.host.ready()).rejects.toMatchObject({ message: 'Module "bad" failed: boom' });
  chart.frame();
  await ready;
});

test('ready: a module that fails when the chart hears of it has not been ready', async () => {
  const chart = new FakeChart();
  const late = lazy();
  chart.host.set([late.entry]);
  const ready = expect(chart.host.ready()).rejects.toBeInstanceOf(ChartError);
  await late.arrive(
    fakeModule('bad', ({ setTheme, watch }) => {
      watch(({ theme }) => theme.background === 'bad' && fail());
      setTheme(themeOf('bad'));
    }),
  );
  await ready;
});

test('ready: rejects when the chart is destroyed first or already was', async () => {
  const chart = new FakeChart();
  chart.host.set([lazy().entry]);
  const before = chart.host.ready();
  chart.host.destroy();
  const destroyed = { name: 'AbortError', message: 'The chart was destroyed' };
  await expect(before).rejects.toMatchObject(destroyed);
  await expect(chart.host.ready()).rejects.toMatchObject(destroyed);
});

test('ready: nobody who does not call it sees an unhandled rejection', async () => {
  const unhandled = vi.fn();
  process.on('unhandledRejection', unhandled);
  const chart = new FakeChart();
  const late = lazy();
  chart.host.set([late.entry, fakeModule('bad', fail)]);
  await late.fail(boom);
  chart.host.destroy();
  await new Promise((resolve) => setTimeout(resolve, 20));
  process.off('unhandledRejection', unhandled);
  expect(unhandled).not.toHaveBeenCalled();
  expect(chart.errors).toHaveLength(2);
});
