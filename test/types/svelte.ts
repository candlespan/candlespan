// The Svelte attachment, written as an app writes it. Checked by `npm run check` and never run: every @ts-expect-error has to
// be an error, and nothing else may be one. What a template sees is in test/types/svelte/.
import type { Component } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { get, type Readable } from 'svelte/store';
import { customDialog } from '../../src/custom-dialog.ts';
import type { Chart, ChartModule, ChartOptions, ChartState, Datafeed } from '../../src/index.ts';
import { localSaved } from '../../src/storage.ts';
import { volume as realVolume } from '../../src/volume.ts';
import { chartAttachment, chartContent, chartState, type CustomChart } from '../../src/svelte.ts';

declare const datafeed: Datafeed;
const base = { symbol: 'AAPL', interval: '1D', datafeed } as const;

type Volume = ChartModule<'volume', { update(options: { height?: number }): void }>;
type Orders = ChartModule<'orders', { place(price: number): void }>;
declare function volume(): Volume;
declare function orders(): Orders;
declare const files: { volume(): Promise<{ volume(): Volume }>; orders(): Promise<{ orders(): Orders }> };

export function options() {
  const attach: Attachment<HTMLDivElement> = chartAttachment(() => base).attach;
  void attach;
  chartAttachment(() => ({
    symbol: 'AAPL',
    interval: '1h',
    datafeed,
    onChange: ({ symbol }) => symbol.trim(),
    onError: ({ code }) => code === 'datafeed',
  }));
  // @ts-expect-error no datafeed
  chartAttachment(() => ({ symbol: 'AAPL', interval: '1h' }));
  // @ts-expect-error case matters
  chartAttachment(() => ({ symbol: 'AAPL', interval: '1H', datafeed }));
  // @ts-expect-error a list of modules is no function
  chartAttachment({ ...base, modules: [volume()] });
  const mine = localSaved('ann', 'main');
  chartAttachment(() => ({ ...base, saved: mine.saved, onSave: mine.save, barWidth: mine.last?.barWidth }));
  chartAttachment(() => ({ ...base, modules: [realVolume()], saved: mine.saved }));
  // @ts-expect-error a number is no text of a chart
  chartAttachment(() => ({ ...base, saved: 5 }));
}

export function modules() {
  const { chart, state } = chartAttachment(() => ({ ...base, modules: [volume()] }));
  get(chart)?.modules.volume?.update({ height: 0.3 });
  void get(state)?.symbol.trim();
  // @ts-expect-error not enabled
  void get(chart)?.modules.orders;
  // @ts-expect-error no price is in it
  void get(state)?.price;
  // @ts-expect-error only the chart writes it
  chart.set(null);
  const any: Readable<Chart | null> = chart;
  void any;

  const several = [volume(), orders()];
  get(chartAttachment(() => ({ ...base, modules: several })).chart)?.modules.orders?.place(1);
  chartAttachment(() => ({
    ...base,
    modules: [
      {
        name: 'logo',
        attach(chart) {
          chart.redraw();
        },
      },
      volume(),
    ],
  }));
  get(
    chartAttachment(() => ({
      ...base,
      modules: [
        () => files.volume().then((m) => m.volume()),
        { title: 'Orders', load: () => files.orders().then((m) => m.orders()) },
      ],
    })).chart,
  )?.modules.orders?.place(1);
  // One that is there only sometimes.
  get(chartAttachment<Volume | Orders>(() => ({ ...base, modules: [volume()] })).chart)?.modules.orders?.place(1);
  void get(chartAttachment(() => ({ ...base, modules: [volume()] })).chart)
    ?.ready()
    .then((modules) => modules.volume.update({}));
}

/** A function of the app around it. */
export const mine = (getOptions: () => ChartOptions) => chartAttachment(getOptions);

declare const Deposit: Component<{ chart: CustomChart }>;
declare const Other: Component<{ amount: number }>;

export function withContent(chart: CustomChart) {
  const modules = [customDialog({ name: 'deposit', title: 'Deposit', content: chartContent(Deposit) })];
  get(chartAttachment(() => ({ ...base, modules })).chart)?.modules.deposit?.open();
  // @ts-expect-error it gets the chart, and nothing else
  chartContent(Other);
  const state: Readable<ChartState> = chartState(chart);
  // @ts-expect-error only what the state has
  void get(state).price;
}
