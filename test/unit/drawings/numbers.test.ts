// The numbers of a drawing that are no prices: 1.618 beside "93,82" would be a thousand and more for a German.
import { expect, test, vi } from 'vitest';
import {
  defineDrawing,
  fibonacci,
  fibonacciChannel,
  fibonacciExtension,
  fibonacciFan,
  fibonacciTimeZones,
  longPosition,
  xabcd,
} from '../../../src/drawings.ts';
import { language } from '../../../src/i18n.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { TIMES } from '../../helpers/drawings/frames.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const own = defineDrawing({
  id: 'own',
  name: 'Own',
  points: 1,
  inputs: {},
  shapes: ({ points: [at], number }) => [
    { text: [number(1234.5), number(-0.125), number(2, 1), number(7)].join(' '), at, color: '#123456' },
  ],
});
const available = [
  fibonacci,
  fibonacciExtension,
  fibonacciChannel,
  fibonacciFan,
  fibonacciTimeZones,
  longPosition,
  xabcd,
  own,
];

/** What a drawing with points at these prices says in a language, without the prices that the chart writes. */
function said(locale: string | undefined, tool: (typeof available)[number]['id'], ...prices: readonly number[]) {
  const chart = new DrawingChart({ available });
  if (locale !== undefined) {
    chart.host.set([...chart.modules, language({ locale })]);
  }
  chart.api.add({ tool, points: prices.map((price, i) => ({ time: TIMES[80 + 3 * i]!, price, interval: '1h' })) });
  chart.paint();
  return chart.texts.map(([text]) => text.replace(/ \(.*/, ''));
}

test('levels and ratios have the decimal sign of the chart', () => {
  const levels = ['0', '0,236', '0,382', '0,5', '0,618', '0,786', '1'];
  const further = ['0', '0,618', '1', '1,272', '1,618', '2,618'];
  for (const locale of ['de', 'es', 'it', 'pt-BR', 'tr', 'pl']) {
    expect(said(locale, 'fibonacci', 48, 52), locale).toEqual(levels);
    expect(said(locale, 'fibonacci-extension', 49, 50, 49.5), locale).toEqual(further);
    expect(said(locale, 'fibonacci-channel', 49, 50, 49), locale).toEqual([...levels, '1,618']);
    expect(said(locale, 'fibonacci-fan', 49, 50), locale).toEqual(levels.slice(1, -1));
    expect(said(locale, 'long-position', 50, 52.5, 49), locale).toContain('Risk/reward 1:2,50');
    expect(said(locale, 'xabcd', 48, 52, 50, 51, 49), locale).toEqual(expect.arrayContaining(['0,500', '0,750']));
    expect(said(locale, 'own', 50), locale).toEqual(['1234,5 -0,125 2,0 7']);
  }
});

test('in English, and without a language that writes a comma, they have a point', () => {
  for (const locale of ['en', 'ja']) {
    expect(said(locale, 'fibonacci', 48, 52)).toEqual(['0', '0.236', '0.382', '0.5', '0.618', '0.786', '1']);
    expect(said(locale, 'long-position', 50, 52.5, 49)).toContain('Risk/reward 1:2.50');
    expect(said(locale, 'xabcd', 48, 52, 50, 51, 49)).toEqual(expect.arrayContaining(['0.500', '0.750']));
    expect(said(locale, 'own', 50)).toEqual(['1234.5 -0.125 2.0 7']);
  }
});

test('time zones of a trader can have one too', () => {
  const chart = new DrawingChart({ available });
  chart.host.set([...chart.modules, language({ locale: 'de' })]);
  const points = [48, 52].map((price, i) => ({ time: TIMES[80 + 3 * i]!, price, interval: '1h' as const }));
  chart.api.add({ tool: 'fibonacci-time-zones', points: points as never, inputs: { levels: '0 1.5' } });
  chart.paint();
  expect(chart.texts.map(([text]) => text)).toEqual(['0', '1,5']);
});
