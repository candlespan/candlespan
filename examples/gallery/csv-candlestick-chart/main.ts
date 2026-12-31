import { createChart, type Chart } from '@candlespan/core';
import { volume } from '@candlespan/indicators/volume';
import { parseCsv, textOf, utc, type Rows } from './csv.ts';
import { historyOf, intervalOf } from './datafeed.ts';

const SAMPLE = `time,open,high,low,close,volume
1767261600000,100,103,99,102,12
1767261660000,102,105,101,104,8
1767261720000,104,104,100,101,15
`;

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const [field, inSeconds, file, result] = [
  element<HTMLTextAreaElement>('rows'),
  element<HTMLInputElement>('in-seconds'),
  element<HTMLInputElement>('file'),
  element('result'),
];
let chart: Chart | undefined;

/** As text, and never as HTML: a file can have anything in it. */
function tell(text: string, isWrong = false): void {
  result.textContent = text;
  result.classList.toggle('wrong', isWrong);
  field.setAttribute('aria-invalid', String(isWrong));
}
const refuse = (error: unknown) =>
  tell(`${(error as Error).message}${chart ? ' The chart still shows the last good rows.' : ''}`, true);

function plot(): void {
  let rows: Rows;
  try {
    rows = parseCsv(field.value, inSeconds.checked ? 'seconds' : 'milliseconds');
  } catch (error) {
    return refuse(error);
  }
  // Only now, when every row is good, the chart before goes away.
  chart?.destroy();
  const { bars } = rows;
  const interval = intervalOf(bars);
  // Without a column "volume" the bars have none, and then the pane below the candles is not there.
  chart = createChart(element('chart'), {
    symbol: 'my-file',
    interval,
    datafeed: historyOf(rows, interval),
    modules: [volume()],
    // A few rows get wide candles, and all of them fit on a phone.
    view: { barWidth: Math.min(50, Math.max(8, 240 / bars.length)), rightBars: 1 },
  });
  tell(`Rows: ${bars.length}. First: ${utc(bars[0]!.time)}. Last: ${utc(bars.at(-1)!.time)}. One bar: ${interval}.`);
}

function use(text: string, seconds = false): void {
  field.value = text;
  inSeconds.checked = seconds;
  plot();
}

element('sample').onclick = () => use(SAMPLE);
element('seconds').onclick = () => use(SAMPLE.replace(/000,/g, ','), true);
element('duplicate').onclick = () => use(SAMPLE.replace('1767261660000', '1767261600000'));
element('plot').onclick = plot;
element('reset').onclick = () => {
  chart?.destroy();
  chart = undefined;
  field.value = '';
  inSeconds.checked = false;
  tell('There are no rows and no chart now.');
};

// The input of the browser is hidden, and this button opens it.
element('choose').onclick = () => file.click();
file.onchange = async () => {
  const [chosen] = file.files!;
  if (!chosen) {
    return;
  }
  try {
    field.value = await textOf(chosen);
    plot();
  } catch (error) {
    refuse(error);
  }
  file.value = ''; // so that the same file can be chosen again
};

use(SAMPLE);
