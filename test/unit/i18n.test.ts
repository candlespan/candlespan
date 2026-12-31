import { expect, test } from 'vitest';
import { language } from '../../src/i18n.ts';
import { checkTexts, pl } from '../../src/i18n/pl.ts';
import { defineIndicator, rsi } from '../../src/indicators.ts';
import type { Language } from '../../src/types.ts';
import { FakeChart, fakeModule } from '../helpers/fake-module.ts';

test('language: a malformed locale throws RangeError, no locale means that of the browser', () => {
  for (const locale of ['not a locale', 'pl_PL', '']) {
    expect(() => language({ locale })).toThrow(RangeError);
  }
  const chart = new FakeChart();
  chart.host.set([language({ locale: 'de-CH' })]);
  expect(chart.host.language).toEqual({ locale: 'de-CH' });
  chart.host.set([language({ texts: { Retry: 'Nochmal' } })]);
  expect(chart.host.language).toEqual({ texts: { Retry: 'Nochmal' } });
  expect(chart.errors).toEqual([]);
});

test('language: what is no object throws TypeError, a field of the app does not', () => {
  for (const wrong of ['pl', 5, null, undefined] as unknown as Language[]) {
    expect(() => language(wrong)).toThrow(new TypeError('language: has to be an object'));
  }
  expect(() => language({ locale: 'pl', label: 'Polski' } as Language)).not.toThrow();
  for (const typo of ['text', 'local', 'textsPl']) {
    expect(() => language({ [typo]: {} })).toThrow(new TypeError(`language: unknown field "${typo}"`));
  }
});

test('language makes a module that sets it, for several charts at once', () => {
  const polish = language(pl);
  for (const { host } of [new FakeChart(), new FakeChart()]) {
    const own = fakeModule('own');
    host.set([own, polish]);
    expect(host.language).toEqual(pl);
    expect(own.charts[0]!.text('{module}: error', { module: 'volume' })).toBe('volume: błąd');
  }
});

test('a language that can only fail on the chart is an error of the module "language"', () => {
  const own = { locale: 'pl' };
  const module = language(own);
  own.locale = 'not a locale';
  const { host } = new FakeChart();
  host.set([module]);
  expect(host.failed).toEqual(['language']);
});

test('nobody can change Polish for the other charts of the page', () => {
  expect(() => ((pl.texts as Record<string, string>).Retry = 'x')).toThrow(TypeError);
  expect(() => (pl.locale = 'de')).toThrow(TypeError);
});

test('Polish has a text for every key, with every {placeholder} of it', () => {
  const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [english, polish] of Object.entries(pl.texts!)) {
    expect(polish.trim()).not.toBe('');
    expect(placeholders(polish)).toEqual(placeholders(english));
  }
});

test('checkTexts: finds the keys that are no text of the library and none of the page', () => {
  expect(checkTexts(pl.texts!)).toEqual([]);
  const inputs = { ...rsi.inputs, length: { ...rsi.inputs.length, label: 'Trend bars' } };
  const trend = defineIndicator({
    ...rsi,
    id: 'acme/trend',
    name: 'Acme Trend',
    keywords: ['house view'],
    group: 'Acme',
    inputs,
  });
  const own = { 'Acme Trend': 'a', 'house view': 'b', Acme: 'c', 'Trend bars': 'd', 'Not for your account': 'e' };
  const texts = { 'Not live': 'g', 'Not Live': 'h', constructor: 'i', ...own };
  expect(checkTexts(texts, [trend, { 'acme/trend': 'Not for your account' }])).toEqual(['Not Live', 'constructor']);
  expect(checkTexts(texts, Object.keys(own))).toEqual(['Not Live', 'constructor']);
  expect(checkTexts(texts)).toEqual(['Not Live', 'constructor', ...Object.keys(own)]);
  // One that has itself in it does not hang.
  const round: { self?: unknown } = {};
  round.self = round;
  expect(checkTexts({ x: 'y' }, [round])).toEqual(['x']);
});
