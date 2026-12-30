import { Component, computed, signal, viewChild } from '@angular/core';
import { CandlespanChart, chartContent } from '@candlespan/angular';
import type { ChartOptions, ChartState, Interval } from '@candlespan/core';
import { customPanel } from '@candlespan/core/custom-panel';
import { ema, indicators, macd, rsi, sma } from '@candlespan/indicators';
import { localSaved } from '@candlespan/core/storage';
import { dark, theme } from '@candlespan/core/theme';
import { volume } from '@candlespan/indicators/volume';
import { createDatafeed } from './datafeed';
import { Notes } from './notes';

const LABELS: Record<ChartState['status'], string> = {
  loading: 'Loading',
  ready: 'Live',
  empty: 'No data',
  failed: 'Failed',
};

@Component({
  selector: 'app-root',
  imports: [CandlespanChart],
  template: `
    <header>
      <label
        >Symbol
        <select #symbols (change)="choose(symbols.value, interval())">
          @for (each of symbolList; track each) {
            <option [selected]="each === symbol()">{{ each }}</option>
          }
        </select>
      </label>
      <label
        >Interval
        <select #intervals (change)="choose(symbol(), intervals.value)">
          @for (each of intervalList; track each) {
            <option [selected]="each === interval()">{{ each }}</option>
          }
        </select>
      </label>
      <button type="button" (click)="toggle()">{{ shown() ? 'Hide chart' : 'Show chart' }}</button>
    </header>
    <p><span role="status">{{ status() }}</span><span role="alert">{{ state()?.message ?? error() }}</span></p>
    @if (shown()) {
      <candlespan-chart class="chart" [options]="options()" />
    } @else {
      <div class="chart"></div>
    }
    <footer>Market data from Binance's public API. Anyone who ships it has to check Binance's terms.</footer>
  `,
})
export class App {
  protected readonly symbolList = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
  protected readonly intervalList: Interval[] = ['1m', '5m', '15m', '1h', '4h', '1D', '1W'];
  // globalThis and not window: this field also runs during server-side rendering.
  protected readonly datafeed = createDatafeed(globalThis);
  protected readonly modules = [
    theme({ ...dark, up: '#2dd4bf', down: '#fb7185' }), // your own colors
    volume(),
    // `initial` is for a trader who has never changed the list.
    indicators({ available: [sma, ema, rsi, macd], initial: [{ id: 'sma', inputs: { length: 50 } }] }),
    customPanel({ name: 'notes', title: 'Notes', content: chartContent(Notes) }), // a component of your own
  ];
  // What the trader sets, in this browser. In place of 'you' goes your id of the trader, and 'main' names this chart.
  protected readonly mine = localSaved('you', 'main');
  // Where the trader was, unless the lists do not have that any more.
  protected readonly symbol = signal(this.symbolList.find((each) => each === this.mine.last?.symbol) ?? 'BTCUSDT');
  protected readonly interval = signal(this.intervalList.find((each) => each === this.mine.last?.interval) ?? '1m');
  protected readonly shown = signal(true);
  // What the chart gets when one of the signals in it changes.
  protected readonly options = computed(() => {
    this.shown(); // each new chart begins with what the trader has set until then
    return {
      symbol: this.symbol(),
      interval: this.interval(),
      datafeed: this.datafeed,
      modules: this.modules,
      saved: this.mine.saved,
      barWidth: this.mine.last?.barWidth,
      onSave: this.mine.save,
      onChange: (state) => this.mine.moved(state),
      onError: (error) => {
        console.warn(error);
        this.error.set(`Last error: ${error.message}`);
      },
    } satisfies ChartOptions;
  });
  private readonly chart = viewChild(CandlespanChart);
  // Null without a chart. While it has failed, `message` says why.
  protected readonly state = computed(() => this.chart()?.state() ?? null);
  protected readonly status = computed(() => {
    const state = this.state();
    if (!state) return this.shown() ? '' : 'Closed';
    return state.status === 'ready' && !state.live ? 'Not live' : LABELS[state.status];
  });
  protected readonly error = signal('');

  protected choose(symbol: string, interval: string): void {
    this.error.set('');
    this.symbol.set(symbol);
    this.interval.set(interval as Interval);
  }

  protected toggle(): void {
    this.shown.update((shown) => !shown);
    this.error.set('');
  }
}
