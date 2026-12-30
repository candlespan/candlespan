// The Angular component, written as an app writes it. The compiler of Angular checks the templates in test/package.ts: with strict
// templates, against the built packages. Never run.
import { Component, computed, input, signal, viewChild, type Signal } from '@angular/core';
import { CandlespanChart, chartContent, chartState, type CustomChart } from '../../../src/angular.ts';
import { customPanel } from '../../../src/custom-panel.ts';
import type { Chart, ChartModule, ChartOptions, ChartState, Datafeed } from '../../../src/index.ts';
import { localSaved } from '../../../src/storage.ts';
import { volume } from '../../../src/volume.ts';

type Orders = ChartModule<'orders', { place(price: number): void }>;
declare const files: { orders(): Promise<{ orders(): Orders }> };

@Component({ selector: 'app-news', template: '<button (click)="chart().close()">{{ state().symbol }}</button>' })
export class News {
  readonly chart = input.required<CustomChart>();
  readonly state: Signal<ChartState> = chartState(this.chart);
}

/** The types of the modules reach the template. */
@Component({
  selector: 'app-prices',
  imports: [CandlespanChart],
  template: `
    <button (click)="symbol.set('MSFT')">MSFT</button>
    <button (click)="box.chart()?.modules?.volume?.set({ color: 'direction' })">{{ box.state()?.status }}</button>
    <button (click)="box.chart()?.modules?.news?.open()">News</button>
    <button (click)="box.chart()?.modules?.orders?.place(1)">Buy</button>
    <candlespan-chart #box class="wide" style="height: 480px" [options]="options()" />
  `,
})
export class Prices {
  readonly datafeed = input.required<Datafeed>();
  readonly symbol = signal('DEMO');
  readonly mine = localSaved('ann', 'main');
  readonly modules = [
    volume(),
    customPanel({ name: 'news', title: 'News', content: chartContent(News) }),
    () => files.orders().then((m) => m.orders()),
  ];
  readonly options = computed(
    () =>
      ({
        symbol: this.symbol(),
        interval: '1m',
        datafeed: this.datafeed(),
        modules: this.modules,
        saved: this.mine.saved,
        onSave: this.mine.save,
        onChange: ({ symbol }) => this.symbol.set(symbol),
        onError: ({ code }) => code === 'datafeed',
      }) satisfies ChartOptions,
  );
  readonly box = viewChild<CandlespanChart<(typeof this.modules)[number]>>('box');
  readonly any = viewChild(CandlespanChart);

  check(): void {
    const chart = this.box()?.chart();
    chart?.modules.volume?.set({ height: 0.3 });
    // @ts-expect-error not enabled
    void chart?.modules.alerts;
    // @ts-expect-error no price is in it
    void this.box()?.state()?.price;
    // @ts-expect-error only the chart writes it
    this.box()?.chart.set(null);
    const any: Chart | null | undefined = this.any()?.chart();
    void any;
    void chart?.ready().then((modules) => modules.volume.set({}));
  }

  readonly wrong = computed(
    // @ts-expect-error a name that no option has
    () => ({ symbol: 'DEMO', interval: '1m', datafeed: this.datafeed(), theme: 'dark' }) satisfies ChartOptions,
  );
}

/** Any options, with a type for the field. */
@Component({ selector: 'app-plain', imports: [CandlespanChart], template: '<candlespan-chart [options]="options" />' })
export class Plain {
  readonly options: ChartOptions = { symbol: 'DEMO', interval: '1m', datafeed: {} as Datafeed };
}
