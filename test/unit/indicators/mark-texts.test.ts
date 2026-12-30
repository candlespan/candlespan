import { expect, test } from 'vitest';
import { defineIndicator, type Indicator } from '../../../src/indicators.ts';
import type { LaterIndicator } from '../../../src/indicators/later.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';
import { INPUTS, laterValues, minutes } from '../../helpers/later-values.ts';

const mark = { type: 'mark', color: 'color', place: 'above' } as const;
const inputs = { color: { type: 'color', label: 'Color', default: '#00ff00' } } as const;
/** Writes 'High' at bar 1. */
const quiet = defineIndicator({
  id: 'quiet',
  name: 'Quiet',
  inputs,
  warmup: () => 0,
  pane: 'main',
  plots: { turn: mark },
  calculate: (bars) => ({ turn: bars.map((_, i) => (i === 1 ? 'High' : null)) }),
}) as Indicator;
/** Writes other texts at every bar and in every calculation. */
let count = 0;
const busy = defineIndicator({
  id: 'busy',
  name: 'Busy',
  inputs,
  warmup: () => 0,
  pane: 'main',
  plots: { one: mark, other: mark },
  calculate: (bars) => ({ one: bars.map(() => `One ${count++}`), other: bars.map(() => `Other ${count++}`) }),
}) as Indicator;

test('the texts of one chart stay, however many another chart writes', () => {
  const chart = new IndicatorChart(indicators({ available: [quiet], initial: [{ id: 'quiet' }] }));
  const bars = barsOf([1, 2, 3, 4]);
  const row = () => chart.frame({ bars, at: 1 })[0]!.layers[0]!.texts;
  expect(row()).toEqual(['High']);
  const other = new IndicatorChart(indicators({ available: [busy], initial: [{ id: 'busy' }] }));
  const many = barsOf(Array.from({ length: 30_000 }, () => 1));
  for (let i = 0; i < 3; i++) {
    const { texts } = other.frame({ bars: [...many], from: 0, to: 1, at: 0 })[0]!.layers[0]!;
    expect(texts).toEqual([expect.stringMatching(/^One \d+$/), expect.stringMatching(/^Other \d+$/)]);
  }
  expect([row(), chart.errors, other.errors]).toEqual([['High'], [], []]);
});

test('more different texts than a page can hold cost only the indicator that writes them, and the page hears of it', () => {
  const chart = new IndicatorChart(
    indicators({ available: [quiet, busy], initial: [{ id: 'quiet' }, { id: 'busy' }] }),
  );
  const bars = barsOf(Array.from({ length: 50_001 }, () => 1));
  const [one, other] = chart.frame({ bars, from: 0, to: 2, at: 1 })[0]!.layers;
  expect([one!.texts, other!.label]).toEqual([['High'], 'Busy: error']);
  expect(chart.errors).toEqual([
    'Module "indicators": Indicator "busy" failed: calculate gave a plot "other" that has one text too many: 100,000 different ones are the most',
  ]);
});

/** A study with a mark. `texts` of its last answer, by the numbers that its values are. */
function markStudy() {
  const each = laterValues({ plots: { value: mark } } as Partial<LaterIndicator>, INPUTS);
  const texts = () => (each.values() ?? []).map((value) => each.later.textAt(value) ?? null);
  return { ...each, texts };
}
const answerOf = (value: readonly (string | null)[], from = 0) => ({
  type: 'values',
  values: { value },
  from,
  warmup: 0,
});

test('a study can write new texts for days, and what it has written before stays with what is sent anew', async () => {
  const { update, clock, answer, texts, report } = markStudy();
  const length = 2000;
  const closes = Array.from({ length }, () => 10);
  update({ bars: minutes(closes) });
  clock.advance(0);
  await answer(answerOf(closes.map((_, i) => `Kept ${i}`)));
  // 80 answers with 1,999 new texts each. The first bar keeps the one that only the first answer had.
  for (let round = 0; round < 80; round++) {
    update({ bars: minutes([10, ...closes.slice(1).map(() => 11 + round)]) });
    clock.advance(0);
    await answer(
      answerOf(
        closes.slice(1).map((_, i) => `Text ${round} ${i}`),
        1,
      ),
    );
  }
  expect([texts()[0], texts()[1], texts().at(-1)]).toEqual(['Kept 0', 'Text 79 0', 'Text 79 1998']);
  expect(report).not.toHaveBeenCalled();
});

test('an answer of a study with too many texts is refused, and the next one counts again', async () => {
  const { update, clock, answer, texts, report } = markStudy();
  const closes = Array.from({ length: 100_001 }, () => 10);
  update({ bars: minutes(closes) });
  clock.advance(0);
  await answer(answerOf(closes.map((_, i) => `Text ${i}`)));
  expect([texts(), String(report.mock.calls[0]![0])]).toEqual([
    [],
    'RangeError: the plot "value" has one text too many: 100,000 different ones are the most',
  ]);
  update({ bars: minutes([...closes, 10]) });
  clock.advance(0);
  await answer(answerOf([...closes, 10].map((_, i) => (i ? null : 'High'))));
  expect(texts()[0]).toBe('High');
});
