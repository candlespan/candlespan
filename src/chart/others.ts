import type { LoaderState } from '../data/loader.ts';
import type { Layer, OtherPrices, OtherSymbol } from '../module-types.ts';
import type { LayerOwner, LayersByPane, OtherRules, OthersChart, OtherSymbols, SymbolOwner } from '../other-rules.ts';
import type { ChosenScale } from '../scale/scale-in-use.ts';
import { ChartError, type Datafeed } from '../types.ts';

export interface OthersInput extends Omit<OthersChart, 'report'> {
  state(): LoaderState; // of the main symbol
  report(error: ChartError): void;
}

/** The other symbols of a chart. Without a module that loads one there is only this. */
export class Others {
  now: OtherSymbols | null = null;
  private readonly chart: OthersInput;

  constructor(chart: OthersInput) {
    this.chart = chart;
  }

  load(rules: OtherRules, owner: SymbolOwner, symbol: string, datafeed?: Datafeed): OtherSymbol {
    if (!this.now) {
      this.now = rules.create({
        ...this.chart,
        report: ({ name }, message, error) =>
          this.chart.report(
            new ChartError(error?.code ?? 'module-error', message, { cause: error?.cause, module: name }),
          ),
      });
      this.stateChanged(null, this.chart.state());
    }
    return this.now.load(owner, symbol, datafeed);
  }

  layer(layer: Layer, prices: OtherPrices, owner: LayerOwner): Layer {
    if (!this.now) {
      throw new TypeError('A layer with `other` needs loadSymbol');
    }
    return this.now.layer(layer, prices, owner);
  }

  scale(chosen: ChosenScale, panes: LayersByPane): ChosenScale {
    return this.now ? this.now.scale(chosen, panes) : chosen;
  }

  /** The main symbol has another state. `before`: null for none. */
  stateChanged(before: LoaderState | null, { kind }: LoaderState, replaced = false): void {
    // Right after a reload it still has its old bars and nothing of a new datafeed yet.
    if (kind !== 'loading' && (before?.kind !== 'ready' || replaced)) {
      this.now?.begin(kind !== 'failed');
    }
  }
}
