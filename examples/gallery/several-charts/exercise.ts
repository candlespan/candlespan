// The line below the header: an exercise with bars that are always the same.
import type { Bar, Chart, Datafeed } from '@candlespan/core';
import { builtIntervals } from '@candlespan/core/built-intervals';
import type { Linked, LinkedApi } from '@candlespan/layouts/linked';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const [button, hint, other] = [element('fixed'), element('hint'), element<HTMLInputElement>('other')];

const [FROM, UNTIL] = [Date.UTC(2026, 11, 28, 9, 50), Date.UTC(2026, 11, 28, 10, 3)];
const isInMinute = ({ time }: Bar) => time >= Date.UTC(2026, 11, 28, 10, 0) && time < Date.UTC(2026, 11, 28, 10, 1);

/** Bars of 5 seconds in a wave around this price. */
function wave(price: number): Bar[] {
  const at = (time: number) => Math.round(price * (100 + Math.sin(time / 40_000) + Math.sin(time / 9000) / 3)) / 100;
  return Array.from({ length: (UNTIL - FROM) / 5000 }, (_, i) => {
    const time = FROM + i * 5000;
    const [open, close] = [at(time), at(time + 5000)];
    return {
      time,
      open,
      close,
      high: Math.max(open, close) + 0.05,
      low: Math.min(open, close) - 0.05,
      volume: 10 + (i % 7),
      closed: true,
    };
  });
}
// Nobody trades the second one between 10:00 and 10:01, so it has no bars there.
const bars: Record<string, Bar[]> = { FIXED: wave(100), QUIET: wave(40).filter((bar) => !isInMinute(bar)) };

const fixed = builtIntervals(
  {
    resolveSymbol: async (symbol) => ({
      id: symbol,
      name: symbol,
      tickSize: 0.01,
      timezone: 'Etc/UTC',
      hours: '24/7',
      intervals: ['5s'],
    }),
    getBars: async ({ symbol, before = Infinity }) => bars[symbol.id]!.filter(({ time }) => time < before),
    subscribeBars: () => () => {},
  },
  { '15s': '5s', '30s': '5s', '1m': '5s' },
);

/** This datafeed, with the two symbols of the exercise. */
export function withExercise(datafeed: Datafeed): Datafeed {
  const of = (symbol: string) => (symbol in bars ? fixed : datafeed);
  return {
    resolveSymbol: (symbol, signal) => of(symbol).resolveSymbol(symbol, signal),
    getBars: (request, signal) => of(request.symbol.id).getBars(request, signal),
    subscribeBars: (request, handlers) => of(request.symbol.id).subscribeBars(request, handlers),
  };
}

export function startExercise(link: Linked, charts: () => readonly Chart[]): void {
  /** The last chart shows a symbol of its own, or that of the others again. */
  function setOther(isOther: boolean): void {
    const last = charts().at(-1)!;
    (last.modules as { linked?: LinkedApi }).linked?.update({ symbol: !isOther });
    if (isOther) {
      last.update({ symbol: 'QUIET' });
    }
    other.checked = isOther;
  }
  button.onclick = () => {
    setOther(false);
    link.set({ symbol: 'FIXED' });
  };
  other.onchange = () => setOther(other.checked);
  // Before the watchlist sets a symbol for all charts.
  element('watchlist').addEventListener('click', () => setOther(false), { capture: true });
  link.watch(() => {
    const isExercise = (link.activeChart?.symbol ?? '') in bars;
    hint.hidden = !isExercise;
    button.setAttribute('aria-pressed', String(isExercise));
  });
}
