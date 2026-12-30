import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { dark, light, themes } from '../../../src/theme.ts';
import type { Theme } from '../../../src/types.ts';
import { FakeChart, themeOf } from '../../helpers/fake-module.ts';

vi.mock('../../../src/render/css-color.ts', async () => {
  const { readColor } = await import('../../helpers/read-color.ts');
  return { cssColors: () => readColor };
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const [A, B, C] = [themeOf('#0a0a0a'), themeOf('#0b0b0b'), themeOf('#0c0c0c')];

/** A loader whose answers a test gives itself. */
function later() {
  const answers: { resolve(theme: Theme): void; reject(reason: unknown): void }[] = [];
  const load = vi.fn(() => new Promise<Theme>((resolve, reject) => answers.push({ resolve, reject })));
  return { load, answers };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

type Api = { readonly now: string | undefined; use(name: string): Promise<void> };

function chartWith(options: Parameters<typeof themes<string>>[0]) {
  const chart = new FakeChart();
  const seen: string[] = [];
  chart.state.watch(({ theme }) => seen.push(theme.background));
  const module = themes(options);
  chart.host.set([module]);
  return { chart, seen, module, api: chart.host.apis.themes as Api };
}

/** How a `use` ends. */
const outcome = (use: Promise<void>) =>
  use.then(
    () => 'done',
    (error: Error) => error.name,
  );

test('a theme that is here is there at once, and `use` changes it', async () => {
  const { chart, api } = chartWith({ available: { a: A, b: B }, initial: 'a' });
  expect([chart.host.theme, api.now]).toEqual([A, 'a']);
  const use = api.use('b');
  expect([chart.host.theme, api.now]).toEqual([B, 'b']);
  await expect(use).resolves.toBeUndefined();
});

test('the old look stays until the new one is loaded, and nothing is loaded before it is used', async () => {
  const b = later();
  const { chart, api, seen } = chartWith({ available: { a: A, b: b.load }, initial: 'a' });
  expect(b.load).not.toHaveBeenCalled();
  const use = api.use('b');
  await settle();
  expect([chart.host.theme, api.now]).toEqual([A, 'a']);
  b.answers[0]!.resolve(B);
  await use;
  expect([chart.host.theme, api.now]).toEqual([B, 'b']);
  expect(seen).toEqual(['#0a0a0a', '#0b0b0b']);
});

test.each([
  ['b first', [0, 1]],
  ['c first', [1, 0]],
])('the last pick counts, whichever answers first: %s', async (_, order) => {
  const [b, c] = [later(), later()];
  const { chart, api, seen } = chartWith({ available: { a: A, b: b.load, c: c.load }, initial: 'a' });
  const ends = [api.use('b'), api.use('c')].map(outcome);
  const answers = [() => b.answers[0]!.resolve(B), () => c.answers[0]!.resolve(C)];
  for (const i of order) {
    answers[i]!();
    await settle();
  }
  expect(await Promise.all(ends)).toEqual(['AbortError', 'done']);
  expect([chart.host.theme, api.now, seen]).toEqual([C, 'c', ['#0a0a0a', '#0c0c0c']]);
  expect(chart.errors).toEqual([]);
});

test('a pick of what is here overtakes one that still loads', async () => {
  const b = later();
  const { chart, api } = chartWith({ available: { a: A, b: b.load }, initial: 'a' });
  const end = outcome(api.use('b'));
  await api.use('a');
  b.answers[0]!.resolve(B);
  expect([await end, chart.host.theme, api.now]).toEqual(['AbortError', A, 'a']);
});

test('one that does not load: the look stays, the page hears of it, and the next `use` tries again', async () => {
  const b = later();
  const { chart, api } = chartWith({ available: { a: A, b: b.load }, initial: 'a' });
  const use = api.use('b');
  b.answers[0]!.reject(new Error('404'));
  await expect(use).rejects.toThrow('The theme "b" cannot be used: 404');
  expect([chart.host.theme, api.now, chart.host.failed]).toEqual([A, 'a', []]);
  expect(chart.errors).toMatchObject([
    { code: 'module-error', module: 'themes', message: expect.stringContaining('"b"') as string },
  ]);
  const again = api.use('b');
  b.answers[1]!.resolve(B);
  await again;
  expect(chart.host.theme).toEqual(B);
});

test.each([
  ['bad colors', () => themeOf('nope'), 'Invalid theme color'],
  ['no theme', () => undefined, 'what was loaded is no theme'],
])('%s: the look and the switcher stay', async (_, bad, why) => {
  const { chart, api } = chartWith({ available: { a: A, b: B, bad: async () => bad() as Theme }, initial: 'a' });
  await expect(api.use('bad')).rejects.toThrow(why);
  expect([chart.host.theme, api.now]).toEqual([A, 'a']);
  await api.use('b');
  expect(chart.host.theme).toEqual(B);
});

test('a name that is not there rejects, and what loads goes on', async () => {
  const b = later();
  const { api, chart } = chartWith({ available: { a: A, b: b.load }, initial: 'a' });
  const use = api.use('b');
  await expect(api.use('toString')).rejects.toThrow(new RangeError('themes: there is no "toString", only a, b'));
  b.answers[0]!.resolve(B);
  await use;
  expect([chart.host.theme, chart.errors]).toEqual([B, []]);
});

test('charts share the load of one function, and it goes on when one of them leaves', async () => {
  const a = later();
  const other = later();
  const [one, two, three] = [a, a, other].map(({ load }) => chartWith({ available: { a: load }, initial: 'a' }));
  expect([a.load.mock.calls.length, other.load.mock.calls.length]).toEqual([1, 1]);
  one!.chart.host.destroy();
  a.answers[0]!.resolve(A);
  await settle();
  expect([one!.chart.host.theme, two!.chart.host.theme, three!.chart.host.theme]).toEqual([undefined, A, undefined]);
  // What is loaded is there in the first frame of the next chart.
  expect(chartWith({ available: { a: a.load }, initial: 'a', background: '#ffffff' }).seen).toEqual(['#0a0a0a']);
  expect(a.load).toHaveBeenCalledTimes(1);
});

test('a chart that is destroyed: the `use` that waits rejects with AbortError', async () => {
  const b = later();
  const { chart, api } = chartWith({ available: { a: A, b: b.load }, initial: 'a' });
  const end = outcome(api.use('b'));
  chart.host.destroy();
  expect(await end).toBe('AbortError');
  b.answers[0]!.resolve(B);
  await settle();
  expect([chart.host.theme, chart.errors]).toEqual([undefined, []]);
});

const loadingChart = (options: Parameters<typeof themes<string>>[0]) => {
  const chart = new FakeChart();
  chart.state.set({ ...chart.state.current, status: 'loading' });
  chart.host.set([themes(options)]);
  return chart;
};

test('until the first one is there only the background can be seen, for half a second', async () => {
  const a = later();
  const chart = loadingChart({ available: { a: a.load }, initial: 'a', background: '#ffffff' });
  const { fontFamily, ...colors } = chart.host.theme!;
  expect([new Set(Object.values(colors)), fontFamily]).toEqual([new Set(['#ffffff']), dark.fontFamily]);
  await vi.advanceTimersByTimeAsync(499);
  expect(chart.host.theme!.text).toBe('#ffffff');
  await vi.advanceTimersByTimeAsync(1);
  expect(chart.host.theme).toEqual({ ...light, background: '#ffffff' });
  a.answers[0]!.resolve(A);
  await settle();
  expect(chart.host.theme).toEqual(A);
});

test.each(['ready', 'empty', 'failed'] as const)(
  'the chart has something to say (%s): it can be read at once',
  (status) => {
    const chart = loadingChart({ available: { a: later().load }, initial: 'a', background: '#101010' });
    chart.state.set({ ...chart.state.current, status });
    expect(chart.host.theme).toEqual({ ...dark, background: '#101010' });
  },
);

test('the first one is there in time: neither the timer nor the prices bring another look', async () => {
  const a = later();
  const chart = loadingChart({ available: { a: a.load }, initial: 'a', background: '#ffffff' });
  a.answers[0]!.resolve(A);
  await settle();
  chart.state.set({ ...chart.state.current, status: 'ready' });
  await vi.advanceTimersByTimeAsync(1000);
  expect(chart.host.theme).toEqual(A);
});

test('the first one cannot be loaded: the chart can be read, and the page hears of it once', async () => {
  const chart = loadingChart({
    available: { a: () => Promise.reject(new Error('offline')) },
    initial: 'a',
    background: '#ffffff',
  });
  await settle();
  expect(chart.host.theme).toEqual({ ...light, background: '#ffffff' });
  expect(chart.errors).toHaveLength(1);
});

test('without a background the chart has its usual look until then', () => {
  expect(loadingChart({ available: { a: later().load }, initial: 'a' }).host.theme).toBeUndefined();
});

test('onChange that picks another one in the middle of a pick: the inner one stays', async () => {
  const { chart, api } = chartWith({ available: { a: A, b: B, c: C }, initial: 'a' });
  chart.on.modulesChanged = () => void (chart.host.theme?.background === '#0b0b0b' && api.use('c'));
  await api.use('b');
  expect([chart.host.theme, api.now]).toEqual([C, 'c']);
});

test('bad options are refused when the module is made', () => {
  const make = (options: unknown) => () => themes(options as never);
  expect(make({ initial: 'a' })).toThrow('themes: "available" has to be an object');
  expect(make({ available: { a: 'dark' }, initial: 'a' })).toThrow(
    'themes: "a" has to be a theme or a function that loads one',
  );
  expect(make({ available: { a: A }, initial: 'b' })).toThrow('themes: there is no "b", only a');
  expect(make({ available: {}, initial: 'b' })).toThrow('themes: there is no "b", only an empty list');
});
