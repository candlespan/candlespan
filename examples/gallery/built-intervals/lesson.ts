// The panel beside the chart. The rows are what the exchange has sent, and the candle below them is what the chart shows. Nothing is
// counted here: compare them yourself.
import type { Bar, Chart, Datafeed } from '@candlespan/core';
import { builtIntervals, type BuiltFrom } from '@candlespan/core/built-intervals';
import type { ViewApi } from '@candlespan/core/view';
import { correct, exchange, quiet } from './exchange.ts';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const [caption, table, note, told] = [
  element('candle'),
  element<HTMLTableElement>('minutes'),
  element('note'),
  element('told'),
];
const [earlier, later, update] = (['earlier', 'later', 'update'] as const).map((id) =>
  element<HTMLButtonElement>(id),
) as [HTMLButtonElement, HTMLButtonElement, HTMLButtonElement];
const hide = element<HTMLInputElement>('hide-hours');

const never = new AbortController().signal;

/** The same exchange, but it does not say when it is open. */
const withoutHours: Datafeed = {
  ...exchange,
  async resolveSymbol(symbol, signal) {
    const { hours: _, ...info } = await exchange.resolveSymbol(symbol, signal);
    return info;
  },
};

function rowOf(
  name: string,
  bar: Bar,
  isStrong: (key: 'open' | 'high' | 'low' | 'close') => boolean,
): HTMLTableRowElement {
  const row = document.createElement('tr');
  row.append(Object.assign(document.createElement('th'), { scope: 'row', textContent: name }));
  for (const key of ['open', 'high', 'low', 'close'] as const) {
    row
      .insertCell()
      .append(
        Object.assign(document.createElement(isStrong(key) ? 'b' : 'span'), { textContent: bar[key].toFixed(2) }),
      );
  }
  row.insertCell().textContent = String(bar.volume);
  return row;
}

export function startLesson(chart: Chart, view: ViewApi, built: BuiltFrom): void {
  let chosen: number | undefined; // when the candle in the table begins
  let calls = 0;
  let volume = 11; // of the last quiet minute
  let volumeBefore: number | undefined; // of the candle, until the chart shows another one

  /** The candle that this time belongs to, as a number in the list. */
  const placeOf = (time: number) => (view.bars.now?.bars.filter((bar) => bar.time <= time).length ?? 0) - 1;

  async function show(): Promise<void> {
    const call = ++calls;
    const [now, info] = [view.bars.now, chart.state.info];
    if (!now || !info) {
      return;
    }
    const source = built[now.interval];
    update.disabled = now.interval !== '5m';
    table.hidden = earlier.disabled = later.disabled = !source;
    note.textContent = hide.checked
      ? `Without its hours nobody knows when the first candle of a day begins. The chart offers what the exchange has: ${info.intervals.join(', ')}.`
      : '';
    if (!source) {
      caption.textContent = `${now.interval} comes from the exchange as it is`;
      return;
    }
    // At first, and after another interval: the candle with the quiet minutes.
    if (!now.bars.some(({ time }) => time === chosen)) {
      chosen = now.bars[placeOf(quiet)]?.time;
    }
    const place = now.bars.findIndex(({ time }) => time === chosen);
    const candle = now.bars[place];
    if (!candle) {
      return;
    }
    later.disabled = place === now.bars.length - 1;

    // All that the exchange has from the begin of this candle to the begin of the next one.
    const sources = await exchange.getBars(
      { symbol: info, interval: source, limit: 1000, before: now.bars[place + 1]?.time ?? Infinity },
      never,
    );
    if (call !== calls) {
      return;
    }
    const rows = sources.filter(({ time }) => time >= candle.time);
    const isDay = source === '1D';
    const clock = new Intl.DateTimeFormat(
      'en-GB',
      isDay
        ? { timeZone: 'UTC', day: 'numeric', month: 'short' }
        : { timeZone: info.timezone, hour: '2-digit', minute: '2-digit' },
    );
    const [first, last] = [rows[0], rows.at(-1)];
    if (!first || !last) {
      return;
    }
    caption.textContent = `${now.interval}, ${clock.format(first.time)} to ${clock.format(isDay ? last.time : last.time + 60_000)}: ${rows.length} × ${source}`;
    const isTaken = (bar: Bar) => (key: 'open' | 'high' | 'low' | 'close') =>
      key === 'open' ? bar === first : key === 'close' ? bar === last : bar[key] === candle[key];
    table.tBodies[0]!.replaceChildren(...rows.map((bar) => rowOf(clock.format(bar.time), bar, isTaken(bar))));
    table.tFoot!.rows[1]?.remove();
    table.tFoot!.append(rowOf('Chart', candle, () => true));
    if (volumeBefore === undefined || volumeBefore === candle.volume) {
      return;
    }
    told.textContent = `The last minute has a volume of ${volume} now. The candle had ${volumeBefore}, and has ${candle.volume}.`;
    volumeBefore = undefined;
  }

  function choose(time: number | undefined): void {
    chosen = time;
    volumeBefore = undefined;
    told.textContent = '';
    void show();
  }
  const step = (by: number) => choose(view.bars.now?.bars[placeOf(chosen!) + by]?.time ?? chosen);

  view.bars.watch(() => void show());
  view.update({ onPress: ({ time }) => time !== null && choose(view.bars.now?.bars[placeOf(time)]?.time) });
  earlier.onclick = () => step(-1);
  later.onclick = () => step(1);

  update.onclick = () => {
    choose(quiet);
    volume = volume === 11 ? 13 : 11;
    correct(quiet + 4 * 60_000, volume);
    volumeBefore = view.bars.now?.bars[placeOf(quiet)]?.volume;
    // This candle had closed before the chart was there, so the chart has to ask for the history again.
    chart.reload();
  };

  let before = chart.state.interval;
  hide.onchange = () => {
    told.textContent = '';
    if (hide.checked) {
      before = chart.state.interval;
    }
    // Without its hours the exchange has only its own intervals, so the chart goes to one of them.
    chart.update({
      datafeed: builtIntervals(hide.checked ? withoutHours : exchange, built),
      interval: hide.checked ? '1m' : before,
    });
  };
}
