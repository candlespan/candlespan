// The main pane whose axis writes percentages. Its range, its ticks and everything on it stay prices.
import { expect, test } from 'vitest';
import { resolveConfig } from '../../../src/chart/config.ts';
import { layoutPanes, type PanesInput } from '../../../src/chart/panes.ts';
import { pl } from '../../../src/i18n/pl.ts';
import type { Layer } from '../../../src/module-types.ts';
import { PriceAxis } from '../../../src/scale/price-axis.ts';
import { index100 } from '../../../src/scale/index-100.ts';
import { percent } from '../../../src/scale/percent.ts';
import { LINEAR, PRICES } from '../../../src/scale/scale-in-use.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import { bar } from '../../helpers/bars.ts';

const layer: Layer = { draw() {} };

function laidOut(closes: readonly number[], changes: Partial<PanesInput> = {}, height = 400) {
  const input: PanesInput = {
    bars: closes.map((close, i) => bar(i, close)),
    ...{ panes: [{ layers: [layer] }], manualRange: null, held: null, before: PRICES },
    ...{
      chosen: { labels: percent },
      picked: null,
      symbolName: 'WTI',
      tickSize: 0.01,
      language: { locale: 'en-US' },
      config: resolveConfig({}),
    },
    ...changes,
  };
  const { scale, auto, panes } = layoutPanes(input, height, { from: 0, to: closes.length - 1 });
  const main = panes[0]!;
  return { scale, auto, panes, main, texts: main.ticks.map((tick) => main.relative?.tick(tick)) };
}
const closes = [93.39, 101.24];

test('round percentages, each at its price', () => {
  const { main, texts } = laidOut(closes);
  expect(texts).toEqual(['0%', '+2%', '+4%', '+6%', '+8%']);
  for (const [i, price] of [93.39, 95.2578, 97.1256, 98.9934, 100.8612].entries())
    expect(main.ticks[i]).toBeCloseTo(price, 9);
  expect([main.relative!.tag(101.24), main.format(101.24)]).toEqual(['+8.41%', '101.24']);
});

test('an index: round numbers of its own, and the word only in the tag', () => {
  const { main, texts, scale } = laidOut(closes, { chosen: { labels: index100 } });
  expect([texts, scale.labels]).toEqual([['100', '102', '104', '106', '108'], 'index']);
  expect(main.relative!.tag(101.24)).toBe('Index 108.41');
  expect(laidOut(closes, { chosen: { labels: index100 }, language: pl }).main.relative!.tag(1012.4)).toBe(
    'Indeks 1084,06',
  );
});

test('in the way of the locale', () => {
  expect(laidOut(closes, { language: { locale: 'pl' } }).main.relative!.tag(101.24)).toBe('+8,41%');
});

test('the range is that of the prices', () => {
  const [percent, prices] = [laidOut(closes), laidOut(closes, { chosen: LINEAR })];
  expect([percent.auto, percent.main.axis]).toEqual([prices.auto, prices.main.axis]);
  expect(prices.main.relative).toBeUndefined();
  const manualRange = { min: 80, max: 120 };
  expect(laidOut(closes, { manualRange }).main.axis!.range).toEqual(manualRange);
});

test('on a logarithm', () => {
  const chosen = { logarithm, labels: percent };
  const { texts, scale } = laidOut(
    [100, 60, 185],
    { chosen, config: resolveConfig({ priceAxis: { margin: 0 } }) },
    500,
  );
  expect(texts).toEqual(['-40%', '-30%', '-20%', '-10%', '0%', '+20%', '+40%', '+60%', '+80%']);
  expect(scale.logarithm).toBe(logarithm);
});

test('a base of -36.98: prices, and nothing that is written in percent', () => {
  const oil = [-36.98, 8.91, 13.64];
  const { main, scale } = laidOut(oil);
  expect(main).toEqual({ ...laidOut(oil, { chosen: LINEAR }).main, format: main.format });
  expect([scale.labels, scale.base!.close]).toEqual(['price', -36.98]);
});

test('a logarithm without places: percent on a linear axis', () => {
  const chosen = { logarithm: { ...logarithm, to: () => NaN }, labels: percent };
  const { main, scale, texts } = laidOut(closes, { chosen });
  expect([main.axis, texts]).toEqual([laidOut(closes).main.axis, laidOut(closes).texts]);
  expect(scale).toMatchObject({ logarithm: null, linearFor: null, labels: 'percent' });
});

test('an extra pane has its own numbers', () => {
  const extra = laidOut(closes, { panes: [{ layers: [] }, { layers: [], range: { min: 0, max: 100 } }] }).panes[1]!;
  expect([extra.relative, extra.format(50)]).toEqual([undefined, '50.0000']);
});

test('a drag keeps the base and the texts, whatever arrives', () => {
  const before = laidOut(closes);
  const held = { layer, axis: new PriceAxis(before.main.axis!.range, 400) };
  // The first bar has left the view, and prices are chosen.
  const now = laidOut([200, 101.24], { held, before: before.scale, chosen: LINEAR });
  expect([now.scale, now.main.axis, now.main.ticks, now.texts]).toEqual([
    before.scale,
    before.main.axis,
    before.main.ticks,
    before.texts,
  ]);
});
