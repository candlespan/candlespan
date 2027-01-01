import { expect, test } from 'vitest';
import { pl } from '../../helpers/pl.ts';
import { language, type Language } from '../../../src/i18n.ts';
import { checkAnswer } from '../../../src/indicators/answer.ts';
import { drawMarks, rangeOfMarks, type MarkPlot } from '../../../src/indicators/draw-marks.ts';
import { MarkTexts } from '../../../src/indicators/mark-texts.ts';
import { defineIndicator, type Indicator } from '../../../src/indicators.ts';
import type { Frame, Painter } from '../../../src/module-types.ts';
import type { Bar } from '../../../src/types.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

const { NaN: none } = Number;
const texts = new MarkTexts();
const numberOf = (text: string) => texts.numberOf(text)!;
const textAt = (value: number) => texts.textAt(value);

/** 20 bars from 100 to 110, 10 px wide. The value 100 is at the height 200, 110 at 190. */
const frameOf = (barWidth = 10) =>
  ({
    from: 0,
    to: 19,
    width: 20 * barWidth,
    height: 300,
    barWidth,
    x: (index: number) => (index + 0.5) * barWidth,
    y: (value: number) => 300 - value,
  }) as unknown as Frame;
const edges = () => ({ high: 110, low: 100 });

function drawn(
  marks: Record<number, string>,
  {
    frame = frameOf(),
    place = 'below',
    at = edges,
    back,
    unconfirmed = -1,
  }: {
    frame?: Frame;
    place?: 'above' | 'below';
    at?: (index: number) => { high: number; low: number } | null;
    back?: number;
    unconfirmed?: number;
  } = {},
) {
  const tips: number[][] = [];
  const texts: [string, number, number][] = [];
  let outlines = 0;
  const painter = {
    fill: (one: number[]) => void tips.push([one[2]!, one[3]!]),
    line: () => void outlines++,
    text: (x: number, y: number, text: string) => void texts.push([text, x, y]),
  } as unknown as Painter;
  const values = Float64Array.from({ length: 20 }, (_, i) => numberOf(marks[i] ?? ''));
  const plot: MarkPlot = { type: 'mark', color: 'color', place, back };
  drawMarks(
    painter,
    frame,
    [{ plot, values, inputs: { color: '#00ff00' }, colorAt: () => undefined, textAt, unconfirmed }],
    at,
  );
  return { tips, texts, outlines };
}

test('an arrow below the low or above the high, and the text behind it', () => {
  expect(drawn({ 5: 'Up' })).toMatchObject({ tips: [[55, 206]], texts: [['Up', 55, 222]] });
  expect(drawn({ 5: 'Up' }, { place: 'above' })).toMatchObject({ tips: [[55, 184]], texts: [['Up', 55, 168]] });
});

test('the text stands behind the lows that it covers, and inside of the pane', () => {
  const low = (bar: number, value: number) => (index: number) => ({ high: 110, low: index === bar ? value : 100 });
  expect(drawn({ 5: 'Trend up' }, { at: low(7, 80) }).texts).toEqual([['Trend up', 55, 229]]);
  expect(drawn({ 5: 'Trend up' }, { at: low(9, 50) }).texts).toEqual([['Trend up', 55, 222]]);
  expect(drawn({ 0: 'Trend up' }).texts).toEqual([['Trend up', 30, 222]]);
  expect(drawn({ 19: 'Trend up' }).texts).toEqual([['Trend up', 170, 222]]);
});

test('where the texts have no room the newest ones stay, and every arrow does', () => {
  const { tips, texts } = drawn({ 4: 'Trend up', 8: 'Trend up', 12: 'Trend up' });
  expect(tips).toHaveLength(3);
  expect(texts.map(([, x]) => x)).toEqual([125, 45]);
  expect(drawn({ 5: 'Up' }, { frame: frameOf(5.9) }).texts).toEqual([]);
});

test('a second indicator at the same bar stands behind the first one, and the next picture begins anew', () => {
  const frame = frameOf();
  drawn({ 5: 'Up' }, { frame });
  expect(drawn({ 5: 'Buy' }, { frame })).toMatchObject({ tips: [[55, 232]], texts: [['Buy', 55, 248]] });
  expect(drawn({ 5: 'Buy' }).tips).toEqual([[55, 206]]);
});

test('back, and the middle of the pane where nothing is drawn', () => {
  expect(drawn({ 5: 'High', 1: 'Out of it' }, { back: 3 }).tips).toEqual([[25, 206]]);
  expect(drawn({ 5: 'High' }, { at: () => null }).tips).toEqual([[55, 156]]);
});

test('a mark that can still go is hollow, by the bar at which it was found', () => {
  expect(drawn({ 5: 'Up', 9: 'Up' }, { unconfirmed: 9 })).toMatchObject({
    tips: [[55, 206]],
    outlines: 2,
    texts: [{}, {}],
  });
  expect(drawn({ 5: 'High', 9: 'High' }, { unconfirmed: 9, back: 3 })).toMatchObject({
    tips: [[25, 206]],
    outlines: 2,
  });
});

const turns = (plot: object, pane: 'main' | 'own' = 'main') =>
  defineIndicator({
    id: 'turns',
    name: 'Turns',
    inputs: {
      color: { type: 'color', label: 'Color', default: '#00ff00' },
      other: { type: 'color', label: 'Other', default: '#ff0000' },
    },
    warmup: () => 2,
    pane,
    plots: { turn: { type: 'mark', color: 'color', place: 'above', ...plot } },
    calculate: (bars) => ({
      turn: {
        values: bars.map((_, i) => (i === 3 ? 'High' : i === 4 ? '' : null)),
        colors: bars.map(() => 'other' as const),
      },
    }),
  }) as Indicator;

test('the row has the text at its bar and nothing at another, and no older bars are asked for', () => {
  const chart = new IndicatorChart(indicators({ available: [turns({})], initial: [{ id: 'turns' }] }));
  const at = (at: number) => chart.frame({ bars: barsOf([1, 2, 3, 4, 5, 6]), at })[0]!.layers[0]!;
  expect(at(3).row).toMatchObject({ label: 'Turns', values: [{ text: 'High', color: '#ff0000' }], note: undefined });
  for (const none of [2, 4]) {
    expect(at(none).texts).toEqual([]);
  }
  expect([at(3).history, at(3).range, at(3).fills]).toEqual([
    2,
    { min: 1, max: 6 },
    [expect.objectContaining({ color: '#ff0000' })],
  ]);
  expect(chart.errors).toEqual([]);
});

test('the row says that a mark is not confirmed until its bar has closed, whatever bar it is about, and on every other bar nothing', () => {
  const row = (bars: Bar[], plot = {}) => {
    const chart = new IndicatorChart(
      indicators({ available: [turns(plot)], initial: [{ id: 'turns' }], legend: false }),
    );
    const { row, fills } = chart.frame({ bars, at: 1 })[0]!.layers[0]!;
    return [row?.note?.text, fills.length];
  };
  const four = barsOf([1, 2, 3, 4]);
  expect(row(four)).toEqual(['not confirmed yet', 0]);
  expect(row(four, { back: 1 })).toEqual(['drawn 1 bar later, not confirmed yet', 0]);
  expect(row([...four.slice(0, 3), { ...four[3]!, closed: true }])).toEqual([undefined, 1]);
  expect(row(barsOf([1, 2, 3, 4, 5]))).toEqual([undefined, 1]);
});

test('a mark that was known only later says so, also with legend: false', () => {
  const row = (back: number, own?: Language) => {
    const chart = new IndicatorChart(
      ...(own ? [language(own)] : []),
      indicators({ available: [turns({ back })], initial: [{ id: 'turns' }], legend: false }),
    );
    return chart.frame({ bars: barsOf([1, 2, 3, 4, 5, 6]), at: 1 })[0]!.layers[0]!.row;
  };
  expect(row(2)).toMatchObject({
    always: true,
    values: [{ text: 'High' }],
    note: { text: 'drawn 2 bars later', kind: 'quiet' },
  });
  expect(row(1)!.note!.text).toBe('drawn 1 bar later');
  expect(row(2, pl)!.note!.text).toBe('narysowane później, świece: 2');
});

test('an answer: a text or null, up to 40 letters', () => {
  const check = (turn: unknown) =>
    checkAnswer(
      { type: 'values', values: { turn }, warmup: 0 },
      { bars: 2, known: 0, complete: true },
      turns({}),
      texts,
    );
  expect(check(['High', null])).toMatchObject({ lists: { turn: Float64Array.of(numberOf('High'), none) } });
  expect(() => check([null, 5])).toThrow('the plot "turn" has 5 for bar 1, which is neither a text nor null');
  expect(() => check([null, 'x'.repeat(41)])).toThrow(
    'the plot "turn" has a text of 41 characters for bar 1, and 40 are the most',
  );
});

test('what is wrong with a definition', () => {
  expect(() => turns({ place: 'left' })).toThrow('plot "turn" needs a place, "above" or "below"');
  expect(() => turns({ ahead: 2 })).toThrow('plot "turn" is a mark, which has no "ahead" and no "width"');
  expect(() => turns({ color: 'nope' })).toThrow('plot "turn" needs a color input, "nope" is none');
  expect(() => turns({ back: 0 })).toThrow('needs 1 to 500 bars');
});

test('the prices leave room for the marks that are in view, on their side only', () => {
  const values = Float64Array.from({ length: 20 }, (_, i) => numberOf({ 5: 'High', 12: 'Out of it' }[i] ?? ''));
  const at = (index: number) => ({ high: index === 5 ? 120 : 110, low: 100 });
  const range = (place: 'above' | 'below', from: number, to: number) => {
    const plot: MarkPlot = { type: 'mark', color: 'color', place };
    return rangeOfMarks(
      [{ plot, values, inputs: { color: '#00ff00' }, colorAt: () => undefined, textAt, unconfirmed: -1 }],
      from,
      to,
      at,
    );
  };
  expect([range('above', 0, 9), range('below', 0, 9), range('above', 6, 9)]).toEqual([
    { min: 100, max: 123 },
    { min: 97, max: 120 },
    null,
  ]);
  // Far below the highest bar it needs nothing.
  expect(range('above', 5, 12)).toEqual({ min: 100, max: 123 });
});
