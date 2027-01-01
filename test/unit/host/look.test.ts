import { expect, test } from 'vitest';
import type { Language, Theme } from '../../../src/types.ts';
import { FakeChart, fakeModule, labels, row, themeOf } from '../../helpers/fake-module.ts';

const themed = (name: string) => fakeModule(name, ({ setTheme }) => setTheme(themeOf(name)));
const speaking = (locale: string) => fakeModule(locale, ({ setLanguage }) => setLanguage({ locale }));

test('setTheme and setLanguage: the last entry in the list wins, whenever it called', () => {
  const { host } = new FakeChart();
  const [a, b, pl, de] = [themed('a'), themed('b'), speaking('pl'), speaking('de')];
  host.set([a, b, pl, de]);
  expect(host.theme).toEqual(themeOf('b'));
  expect(host.language).toEqual({ locale: 'de' });
  a.charts[0]!.setTheme(themeOf('late'));
  pl.charts[0]!.setLanguage({ locale: 'en' });
  expect(host.theme).toEqual(themeOf('b'));
  expect(host.language).toEqual({ locale: 'de' });
  host.set([b, a, de, pl]);
  expect(host.theme).toEqual(themeOf('late'));
  expect(host.language).toEqual({ locale: 'en' });
});

test('when that entry leaves or fails, the one before it counts again', () => {
  const chart = new FakeChart();
  const { host } = chart;
  const [a, b, c, pl, de] = [themed('a'), themed('b'), themed('c'), speaking('pl'), speaking('de')];
  host.set([a, b, c, pl, de]);
  host.set([a, b, pl]);
  expect(host.theme).toEqual(themeOf('b'));
  expect(host.language).toEqual({ locale: 'pl' });
  b.charts[0]!.watch(() => {
    throw new Error('boom');
  });
  expect(host.theme).toEqual(themeOf('a'));
  expect(chart.state.current.theme).toEqual(themeOf('a'));
  host.set([]);
  expect(host.theme).toBeUndefined();
  expect(host.language).toBeUndefined();
});

test('switching between two themes shows no third one in between', () => {
  const chart = new FakeChart();
  const seen: string[] = [];
  const [a, b] = [themed('a'), themed('b')];
  chart.host.set([a]);
  chart.state.watch(({ theme }) => seen.push(theme.background));
  chart.host.set([b]);
  expect(seen).toEqual(['b']);
});

test('a bad theme: the module fails, the theme before it stays', () => {
  const chart = new FakeChart();
  const bad = fakeModule('bad', (own) => {
    own.setTheme(themeOf('nope'));
    own.main.addLayer(row('bad'));
  });
  chart.host.set([themed('a'), bad]);
  expect(chart.host.theme).toEqual(themeOf('a'));
  expect(chart.host.failed).toEqual(['bad']);
  expect(labels(chart.host)).toEqual([[]]);
  expect(chart.errors).toMatchObject([{ code: 'module-failed', cause: { message: 'Invalid theme color' } }]);
  expect(bad.cleanup).toHaveBeenCalledTimes(1);
});

test('a bad theme or language that is set later fails the module too, and nothing is thrown at its caller', () => {
  for (const act of [
    (own: ReturnType<typeof fakeModule>) => own.charts[0]!.setTheme(themeOf('nope')),
    (own: ReturnType<typeof fakeModule>) => own.charts[0]!.setTheme(undefined as never),
    (own: ReturnType<typeof fakeModule>) => own.charts[0]!.setLanguage({ locale: 'not_a_locale' }),
    (own: ReturnType<typeof fakeModule>) => own.charts[0]!.setLanguage(undefined as never),
  ]) {
    const chart = new FakeChart();
    const module = themed('a');
    chart.host.set([module]);
    act(module);
    expect(chart.host.failed).toEqual(['a']);
    expect(chart.host.theme).toBeUndefined();
    expect(chart.host.language).toBeUndefined();
    expect(chart.errors).toMatchObject([{ code: 'module-failed' }]);
  }
});

test('a theme or language that its module changes afterwards stays as it was, and nobody else can change it', () => {
  const { host } = new FakeChart();
  const theme = themeOf('a');
  const language = { locale: 'pl', texts: { Retry: 'Ponów' } };
  const own = fakeModule('a', ({ setTheme, setLanguage }) => {
    setTheme(theme);
    setLanguage(language);
  });
  host.set([own]);
  theme.background = 'nope';
  language.locale = 'nope';
  language.texts.Retry = 'nope';
  expect(host.theme).toEqual(themeOf('a'));
  expect(host.language).toEqual({ locale: 'pl', texts: { Retry: 'Ponów' } });
  for (const each of [host.theme, host.language, host.language!.texts]) {
    expect(Object.isFrozen(each)).toBe(true);
  }
  expect(own.charts[0]!.text('Retry')).toBe('Ponów');
});

test('only what a chart knows of a theme or language is taken over', () => {
  const { host } = new FakeChart();
  const tokens: Record<string, unknown> = {};
  tokens.self = tokens;
  host.set([
    fakeModule('a', ({ setTheme, setLanguage }) => {
      setTheme({ ...themeOf('a'), tokens } as Theme);
      setLanguage({ locale: 'pl', texts: { Retry: 'Ponów' }, tokens } as Language);
    }),
  ]);
  expect(host.theme).toStrictEqual(themeOf('a'));
  expect(host.language).toStrictEqual({ locale: 'pl', texts: { Retry: 'Ponów' } });
});

test('text(): the translation of the current language, the English text without one, {count} filled in', () => {
  const { host } = new FakeChart();
  const a = fakeModule('a');
  const pl = fakeModule('pl', ({ setLanguage }) =>
    setLanguage({ locale: 'pl', texts: { '{count} bars': 'Świece: {count}', Retry: 'Ponów' } }),
  );
  host.set([a]);
  const { text } = a.charts[0]!;
  expect(text('{count} bars', { count: 3 })).toBe('3 bars');
  host.set([a, pl]);
  expect(text('{count} bars', { count: 3 })).toBe('Świece: 3');
  expect(text('Retry')).toBe('Ponów');
  expect(text('No data')).toBe('No data');
  host.set([a]);
  expect(text('Retry')).toBe('Retry');
});

test('text() in attach already speaks the language of an entry before it', () => {
  const { host } = new FakeChart();
  const pl = fakeModule('pl', ({ setLanguage }) => setLanguage({ texts: { Volume: 'Wolumen' } }));
  let label = '';
  const a = fakeModule('a', ({ text }) => void (label = text('Volume')));
  host.set([pl, a]);
  expect(label).toBe('Wolumen');
});

test('an empty language is the same as none', () => {
  const { host } = new FakeChart();
  host.set([fakeModule('a', ({ setLanguage }) => setLanguage({}))]);
  expect(host.language).toStrictEqual({});
  host.set([fakeModule('b', ({ setLanguage }) => setLanguage({ locale: undefined, texts: { Retry: 'Ponów' } }))]);
  expect(host.language).toStrictEqual({ texts: { Retry: 'Ponów' } });
});

test('what a theme wants by default is a copy too, and only what it has', () => {
  const { host } = new FakeChart();
  const defaults = { candles: { hollow: true }, grid: { vertical: false } } as unknown as NonNullable<
    Theme['defaults']
  >;
  const before = JSON.parse(JSON.stringify(defaults));
  host.set([fakeModule('a', ({ setTheme }) => setTheme({ ...themeOf('a'), defaults }))]);
  Object.assign(defaults.candles!, { hollow: false });
  Object.assign(defaults.grid!, { vertical: true });
  expect(host.theme!.defaults).toEqual(before);
});
