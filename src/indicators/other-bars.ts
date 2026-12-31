import type { BarsRules } from '../bars-rules.ts';
import { parseInterval } from '../interval.ts';
import type { LegendRow, ModuleChart, OtherSymbol, OtherSymbolRules } from '../module-types.ts';
import { startOf } from '../time/periods.ts';
import type { Bar, Datafeed, Language } from '../types.ts';
import type { Data } from './values-now.ts';

type Note = NonNullable<LegendRow['note']>;
type Matched = readonly (Bar | null)[];

/** What a calculation has got for one symbol. */
interface Asked {
  readonly rules: BarsRules;
  /** What the chart calls it. Null: it is loaded, and not the symbol of the chart itself. */
  readonly own: string | null;
  readonly matched: Matched;
  /** The place of the first bar that both have, -1 for none. */
  readonly first: number;
  /** The place of the first bar of the chart whose values this symbol can still change. */
  readonly open: number;
  readonly from: readonly unknown[]; // see `sourceOf`
}

/** The bar of `other` that begins together with each of `bars`. Null for none: one that only overlaps has a price of another time. */
function together(bars: readonly Bar[], other: readonly Bar[], interval: Data['interval']): Matched {
  const { unit } = parseInterval(interval);
  // Markets stamp a week or a month with different days of it.
  const begins = unit === 'W' || unit === 'M' ? ({ time }: Bar) => startOf(time, interval) : ({ time }: Bar) => time;
  let next = 0;
  return bars.map((bar) => {
    const start = begins(bar);
    while (next < other.length && begins(other[next]!) < start) {
      next++;
    }
    // Of two bars of one week the last one counts.
    while (next + 1 < other.length && begins(other[next + 1]!) === start) {
      next++;
    }
    const found = other[next];
    return found && begins(found) === start ? found : null;
  });
}

/** Where the values begin that the last bar of `other` can still change, or one that is on its way. */
function openFrom(bars: readonly Bar[], matched: Matched, other: readonly Bar[]): number {
  const last = other.at(-1);
  let open = bars.length;
  // Two bars later no price of it is on its way any more. Without that a market on holiday would leave all days open.
  while (open > Math.max(0, bars.length - 2)) {
    const [bar, found] = [bars[open - 1]!, matched[open - 1]];
    if (last && (found ? found !== last || last.closed : last.time > bar.time)) {
      break;
    }
    open--;
  }
  return open;
}

/** The other symbols that one indicator asks for while it calculates. They stay loaded as long as it asks for them. */
export class OtherBars {
  private readonly chart: Pick<ModuleChart, 'loadSymbol' | 'datafeed'>;
  private readonly shown: () => string;
  private readonly loaded = new Map<string, OtherSymbol>();
  private readonly asked = new Map<string, Asked>(); // in the calculation of now, or in the last one
  /** Those that were the symbol of the chart itself, with what it was and where it came from. */
  private readonly were = new Map<string, { readonly info: Data['symbol']; readonly datafeed: Datafeed }>();
  private good: readonly string[] = []; // asked for by the last calculation that did not fail
  private isPlanned = false;
  private isOver = false;

  /** `shown`: the symbol of the chart, as it was asked for. */
  constructor(chart: Pick<ModuleChart, 'loadSymbol' | 'datafeed'>, shown: () => string) {
    this.chart = chart;
    this.shown = shown;
  }

  /** What they are called, for the title. */
  get names(): readonly string[] {
    return [...this.asked].map(([symbol, { own }]) => own ?? this.loaded.get(symbol)?.info?.name ?? symbol);
  }

  /** The row says why there is no value: a symbol is not there, or never has a bar at the same time. */
  get explains(): boolean {
    return [...this.asked].some(
      ([symbol, { own, first }]) => first < 0 || (own === null && this.loaded.get(symbol)?.status !== 'ready'),
    );
  }

  /** Something else has come for a symbol since the last calculation. */
  get hasNews(): boolean {
    return [...this.asked].some(
      ([symbol, { own, from }]) => own === null && this.sourceOf(symbol).some((each, i) => each !== from[i]),
    );
  }

  /** The place of the first bar of the chart whose values one of them can still change. */
  get open(): number {
    return Math.min(Infinity, ...[...this.asked.values()].map(({ open }) => open));
  }

  /** So many bars before the one at `from` it takes until each symbol has `count` bars together with the chart. */
  back(from: number, count: number, most: number): number {
    const backs = [...this.asked.values()].map(({ matched, first }) => {
      // What is left of its first bar is not loaded, and counts as if it were there.
      const start = first < 0 ? from + 1 : Math.min(first, from + 1);
      let found = 0;
      for (let at = from; at >= start && from - at < most; at--) {
        if (matched[at] && ++found >= count) {
          return from - at;
        }
      }
      return from - start + count - found;
    });
    return Math.min(most, Math.max(0, ...backs));
  }

  /** A calculation begins. */
  begin(): void {
    this.asked.clear();
  }

  /** `barsOf` of a calculation with these bars. */
  at(given: OtherSymbolRules, symbol: string, { bars, interval, symbol: info }: Data): Matched {
    const rules = given as BarsRules;
    // Untyped code gets here too.
    if (!rules?.notes) {
      throw new TypeError('barsOf needs `otherSymbols` of @candlespan/core/other-symbols');
    }
    if (!symbol || typeof symbol !== 'string') {
      throw new TypeError(`barsOf needs a symbol, got ${String(symbol)}`);
    }
    const isOwn = symbol === this.shown();
    // While the chart reloads from another datafeed it still shows the bars of before.
    if (isOwn && this.were.get(symbol)?.info !== info) {
      this.were.set(symbol, { info, datafeed: this.chart.datafeed() });
    }
    const from = isOwn ? [] : this.sourceOf(symbol);
    // A second subscription for the symbol of the chart could be a price behind it.
    const other = isOwn ? bars : ((from[0] as readonly Bar[] | undefined) ?? []);
    const matched = isOwn ? bars : together(bars, other, interval);
    this.asked.set(symbol, {
      rules,
      own: isOwn ? info.name : null,
      matched,
      from,
      first: matched.findIndex(Boolean),
      open: isOwn ? Infinity : openFrom(bars, matched, other),
    });
    return matched;
  }

  /** A calculation has ended. One that has failed may not have come to all that it needs. */
  settle(hasFailed: boolean): void {
    if (!hasFailed) {
      this.good = [...this.asked.keys()];
    }
    for (const symbol of this.were.keys()) {
      if (!this.asked.has(symbol) && !this.good.includes(symbol)) {
        this.were.delete(symbol);
      }
    }
    if (this.isPlanned || !(this.missing.length || this.spare.length)) {
      return;
    }
    this.isPlanned = true;
    // Not here: this is the middle of a frame, and it runs code of the datafeed.
    queueMicrotask(() => {
      this.isPlanned = false;
      this.load();
      this.remove(this.spare);
    });
  }

  /** Other inputs: what the calculation has asked for with those of before says nothing. */
  forget(): void {
    this.good = [];
  }

  /** What is wrong with them, or still on its way. */
  note({ text, language }: { text: ModuleChart['text']; language: Language }): Note | undefined {
    const notes = [...this.asked].flatMap(([symbol, { rules, own, first }]): readonly Note[] => {
      if (own !== null) {
        return [];
      }
      const other = this.loaded.get(symbol);
      if (!other && !this.isBehind(symbol)) {
        return [{ text: text('Loading'), kind: 'quiet' }];
      }
      const found: readonly Note[] = !other
        ? [{ text: text('Not from the data source of the chart'), kind: 'error' }]
        : rules.notes(other, other.missing, language);
      const says =
        found.length || first >= 0 ? found : [{ text: text('No bars at the same time'), kind: 'quiet' } as const];
      return this.asked.size > 1
        ? says.map((note) => ({ ...note, text: `${other?.info?.name ?? symbol}: ${note.text}` }))
        : says;
    });
    if (!notes.length) {
      return undefined;
    }
    return {
      text: notes.map((note) => note.text).join(' · '),
      kind: notes.some(({ kind }) => kind === 'error') ? 'error' : 'quiet',
    };
  }

  get canTryAgain(): boolean {
    return [...this.asked.keys()].some((symbol) => this.hasFailed(symbol) || this.isBehind(symbol));
  }

  again(): void {
    // Only now a trader has asked for it.
    for (const symbol of this.were.keys()) {
      if (this.isBehind(symbol)) {
        this.were.delete(symbol);
      }
    }
    this.load();
    for (const [symbol, other] of [...this.loaded]) {
      if (this.hasFailed(symbol)) {
        other.reload();
      }
    }
  }

  destroy(): void {
    this.isOver = true;
    this.asked.clear();
    this.remove([...this.loaded.keys()]);
  }

  /** All that a calculation gets of a symbol: its bars, and whether there will be some. */
  private sourceOf(symbol: string): readonly unknown[] {
    const other = this.loaded.get(symbol);
    return [other?.bars, other?.status];
  }

  private hasFailed(symbol: string): boolean {
    return this.loaded.get(symbol)?.status === 'failed';
  }

  /** It was the symbol of the chart, which has gone to another one and to another datafeed. There the same name can be another company. */
  private isBehind(symbol: string): boolean {
    const [was, asked] = [this.were.get(symbol), this.asked.get(symbol)];
    return (
      was !== undefined && asked?.own === null && !this.loaded.has(symbol) && was.datafeed !== this.chart.datafeed()
    );
  }

  private get missing(): readonly string[] {
    return [...this.asked].flatMap(([symbol, { own }]) =>
      own === null && !this.loaded.has(symbol) && !this.isBehind(symbol) ? symbol : [],
    );
  }

  /** Neither the last calculation nor the last good one needs these. */
  private get spare(): readonly string[] {
    return [...this.loaded.keys()].filter((symbol) => {
      const asked = this.asked.get(symbol);
      return asked ? asked.own !== null : !this.good.includes(symbol);
    });
  }

  private load(): void {
    for (const symbol of this.missing) {
      const { rules } = this.asked.get(symbol) ?? {};
      if (this.isOver || !rules) {
        continue;
      }
      const other = this.chart.loadSymbol(rules, symbol);
      // The datafeed may have taken the indicator off the chart.
      if (this.isOver) {
        other.remove();
      } else {
        this.loaded.set(symbol, other);
      }
    }
  }

  private remove(symbols: readonly string[]): void {
    for (const symbol of symbols) {
      const other = this.loaded.get(symbol);
      this.loaded.delete(symbol);
      other?.remove();
    }
  }
}
