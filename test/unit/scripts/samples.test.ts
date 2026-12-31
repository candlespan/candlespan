import { transform } from 'sucrase';
import { expect, test } from 'vitest';
import { runWithoutSandbox } from '../../../src/script/run.ts';
import { SAMPLES } from '../../../src/scripts/editor/samples.ts';
import { nameIn } from '../../../src/scripts/name-in.ts';
import { generateBars } from '../../helpers/bars.ts';

const symbol = { id: 'ACME', name: 'ACME', tickSize: 0.01, timezone: 'America/New_York', intervals: ['1m'] } as const;
const bars = generateBars(400);

const answerOf = (source: string) => {
  const code = transform(source, { transforms: ['typescript', 'imports'], disableESTransforms: true }).code;
  const answer = runWithoutSandbox({ format: 1, code }, { symbol, interval: '1m', bars });
  if (answer.type === 'problem') {
    throw new Error(JSON.stringify(answer));
  }
  expect(answer.definition.name).toBe(nameIn(source));
  return answer;
};
const valuesOf = (source: string) => answerOf(source).values;
const definitionOf = (source: string) => answerOf(source).definition;
const named = (name: string) => valuesOf(SAMPLES.find((source) => nameIn(source) === name)!);

test.each(SAMPLES.map((source) => [nameIn(source), source]))('"%s" draws each of its lines', (_, source) => {
  const { values, definition } = answerOf(source);
  const least = (plot: string) => (definition.plots[plot]!.type === 'mark' ? 5 : 20);
  for (const [plot, list] of Object.entries(values)) {
    expect(list.filter((value) => value !== null).length).toBeGreaterThan(least(plot));
  }
});

test('"Bands" has an area between its edges, and says what it is', () => {
  const { fills, description } = definitionOf(SAMPLES.find((source) => nameIn(source) === 'Bands')!);
  expect([fills, description]).toEqual([
    [{ between: ['upper', 'lower'], color: 'edge', opacity: 'opacity' }],
    'Average and how far the price moves',
  ]);
});

test('the average price of a day begins anew at midnight of the exchange', () => {
  const { average } = named('Average price of the day') as Record<string, (number | null)[]>;
  const midnight = bars.findIndex(({ time }) => new Date(time).toISOString().slice(11, 16) === '05:00');
  expect(midnight).toBeGreaterThan(0);
  const mean = ({ high, low, close }: (typeof bars)[number]) => (high + low + close) / 3;
  expect(average![midnight]).toBeCloseTo(mean(bars[midnight]!), 9);
  const [a, b] = [bars[midnight]!, bars[midnight + 1]!];
  expect(average![midnight + 1]).toBeCloseTo((mean(a) * a.volume! + mean(b) * b.volume!) / (a.volume! + b.volume!), 9);
});

test('the stop is on one side at a time, on the right one, and only comes closer until the price goes through it', () => {
  const { below, above } = named('Stop that follows') as Record<string, (number | null)[]>;
  let turns = 0;
  bars.forEach(({ close }, i) => {
    const [low, high] = [below![i] ?? null, above![i] ?? null];
    if (i < 13) {
      return expect([low, high]).toEqual([null, null]);
    }
    expect([low, high].filter((value) => value !== null)).toHaveLength(1);
    if (low !== null) {
      expect(low).toBeLessThanOrEqual(close);
    }
    if (high !== null) {
      expect(high).toBeGreaterThanOrEqual(close);
    }
    const [lowBefore, highBefore] = [below![i - 1] ?? null, above![i - 1] ?? null];
    if (low !== null && lowBefore !== null) {
      expect(low).toBeGreaterThanOrEqual(lowBefore);
    }
    if (high !== null && highBefore !== null) {
      expect(high).toBeLessThanOrEqual(highBefore);
    }
    if (i > 13 && (low === null) !== (lowBefore === null)) {
      turns++;
    }
  });
  expect(turns).toBeGreaterThan(1);
});
