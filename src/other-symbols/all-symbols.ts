import type { Layer, OtherPrices } from '../module-types.ts';
import type { LayerOwner, LayersByPane, Main, OthersChart, OtherSymbols, SymbolOwner } from '../other-rules.ts';
import type { ChosenScale } from '../scale/scale-in-use.ts';
import type { Bar, Datafeed } from '../types.ts';
import { LoadedSymbol } from './loaded-symbol.ts';
import { neededTimes } from './needed-times.ts';
import { OtherLayers } from './other-layers.ts';

export class AllSymbols implements OtherSymbols {
  private readonly chart: OthersChart;
  private readonly layers: OtherLayers;
  /** Each with the datafeed that it had when the main symbol last had its bars. Null: it has come after a change since. */
  private readonly symbols = new Map<LoadedSymbol, Datafeed | null>();
  private settled: Pick<Main, 'symbol' | 'datafeed'> | null = null; // what the main symbol was asked from when it last had its bars
  private mayAsk = false; // the main symbol has its first page, or has failed
  private isHeld = false;

  constructor(chart: OthersChart) {
    this.chart = chart;
    this.layers = new OtherLayers(chart);
  }

  load(owner: SymbolOwner, name: string, datafeed?: Datafeed): LoadedSymbol {
    const main = this.chart.main();
    const symbol: LoadedSymbol = new LoadedSymbol(name, datafeed ?? main.datafeed, !datafeed, owner, this.chart, {
      gone: () => this.symbols.delete(symbol),
      joins: () => this.join(symbol),
    });
    this.join(symbol);
    if (this.mayAsk) {
      symbol.load(main.interval);
    }
    return symbol;
  }

  layer(layer: Layer, prices: OtherPrices, owner: LayerOwner): Layer {
    return this.layers.wrap(layer, prices, owner);
  }

  scale(chosen: ChosenScale, panes: LayersByPane): ChosenScale {
    return this.layers.scale(chosen, panes);
  }

  wait(): void {
    this.mayAsk = false;
    this.layers.period.stop();
    const { interval } = this.chart.main();
    for (const symbol of [...this.symbols.keys()]) {
      if (symbol.interval && symbol.interval !== interval) {
        symbol.clear();
      }
    }
    this.follow();
  }

  follow(): void {
    for (const symbol of [...this.symbols.keys()]) {
      const datafeed = this.datafeedOf(symbol);
      if (datafeed === symbol.datafeed) {
        continue;
      }
      // The bars that it shows can be of another company, and could be seen once the chart goes back.
      if (this.hasMoved(this.chart.main())) {
        symbol.startOver(datafeed);
      } else {
        symbol.reloadFrom(datafeed);
      }
    }
  }

  begin(loaded: boolean): void {
    this.mayAsk = true;
    this.follow();
    const main = this.chart.main();
    const moved = this.hasMoved(main)
      ? [...this.symbols].flatMap(([symbol, before]) => (symbol.follows && before && !symbol.isBehind ? symbol : []))
      : [];
    const stay = moved.filter(({ datafeed }) => datafeed !== main.datafeed);
    // The chart can also have come back to the datafeed that one has stayed with.
    for (const symbol of [...this.symbols.keys()]) {
      symbol.isBehind = stay.includes(symbol) || (symbol.isBehind && symbol.datafeed !== main.datafeed);
    }
    if (loaded) {
      this.settled = { symbol: main.symbol, datafeed: main.datafeed };
      for (const each of this.symbols.keys()) {
        this.symbols.set(each, each.datafeed);
      }
    }
    for (const symbol of [...this.symbols.keys()]) {
      // A datafeed may have changed the chart meanwhile.
      if (symbol.waits && this.mayAsk) {
        symbol.load(main.interval);
      }
    }
    for (const owner of new Set(stay.map((symbol) => symbol.owner))) {
      const names = stay.flatMap((symbol) => (symbol.owner === owner ? symbol.name : [])).join(', ');
      const what = 'The datafeed and the symbol of the chart changed together';
      this.chart.report(
        owner,
        `${what}. ${names} can be something else at the new one, so they show no prices until they load again. Load them with a datafeed of their own.`,
      );
    }
  }

  reload(): void {
    for (const symbol of [...this.symbols.keys()]) {
      symbol.reloadFrom(this.datafeedOf(symbol));
    }
  }

  drawn(layout: Parameters<OtherSymbols['drawn']>[0], bars: readonly Bar[]): void {
    // With one in the main pane, all of them count from the same bar, which can be out of view.
    const base = this.layers.isInMain && layout.scale.base ? layout.scale.base.time : null;
    for (const symbol of [...this.symbols.keys()]) {
      // One by one: what is no number in one must not hide what another one needs.
      const history = symbol.owner.layers().reduce((most, { history = 0 }) => (history > most ? history : most), 0);
      const times = neededTimes(layout, bars, base, history);
      if (times) {
        symbol.need(times.view, times.ask, bars[0]!.time);
      }
    }
  }

  during(frame: () => void): void {
    if (this.isHeld) {
      return frame();
    }
    this.layers.period.check();
    const held = [...this.symbols.keys()];
    this.isHeld = true;
    for (const symbol of held) {
      symbol.hold();
    }
    try {
      return frame();
    } finally {
      this.isHeld = false;
      for (const symbol of held) {
        symbol.letGo();
      }
    }
  }

  destroy(): void {
    for (const symbol of [...this.symbols.keys()]) {
      symbol.destroy();
    }
    this.symbols.clear();
    this.layers.period.stop();
  }

  /** It has the datafeed of the chart from now on. Returns that. */
  private join(symbol: LoadedSymbol): Datafeed {
    const [main, { settled }] = [this.chart.main(), this];
    this.symbols.set(
      symbol,
      settled?.symbol === main.symbol && settled.datafeed === main.datafeed ? main.datafeed : null,
    );
    return main.datafeed;
  }

  /** Both are others since the main symbol had its bars: then the same name can be another company. */
  private hasMoved({ symbol, datafeed }: Main): boolean {
    return this.settled !== null && this.settled.symbol !== symbol && this.settled.datafeed !== datafeed;
  }

  private datafeedOf(symbol: LoadedSymbol): Datafeed {
    if (!symbol.follows || symbol.isBehind) {
      return symbol.datafeed;
    }
    const main = this.chart.main();
    return (this.hasMoved(main) && this.symbols.get(symbol)) || main.datafeed;
  }
}
