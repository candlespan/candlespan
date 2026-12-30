// The Vue composables, written as an app writes them. Checked by `npm run check` and never run: every @ts-expect-error has to
// be an error, and nothing else may be one. What a template sees is in test/types/vue/.
import { computed, defineComponent, h, ref, shallowRef, useTemplateRef, type ShallowRef } from 'vue';
import { customDialog } from '../../src/custom-dialog.ts';
import type { Chart, ChartModule, ChartOptions, ChartState, Datafeed } from '../../src/index.ts';
import { localSaved } from '../../src/storage.ts';
import { volume as realVolume } from '../../src/volume.ts';
import { useChart, useChartContent, useChartState, type CustomChart } from '../../src/vue.ts';

declare const datafeed: Datafeed;
const base = { symbol: 'AAPL', interval: '1D', datafeed } as const;

type Volume = ChartModule<'volume', { update(options: { height?: number }): void }>;
type Orders = ChartModule<'orders', { place(price: number): void }>;
declare function volume(): Volume;
declare function orders(): Orders;
declare const files: { volume(): Promise<{ volume(): Volume }>; orders(): Promise<{ orders(): Orders }> };

export function hosts() {
  const host = useTemplateRef<HTMLDivElement>('host');
  useChart(host, () => base);
  useChart(ref<HTMLElement>(), () => base);
  useChart(shallowRef<HTMLElement | null>(null), () => base);
  useChart(
    computed(() => (base.symbol ? host.value : null)),
    () => base,
  );
  useChart(
    () => host.value,
    () => base,
  );
  // @ts-expect-error no element
  useChart(ref('host'), () => base);
}

const host = shallowRef<HTMLElement | null>(null);

export function options() {
  useChart(host, () => ({
    symbol: 'AAPL',
    interval: '1h',
    datafeed,
    onChange: ({ symbol }) => symbol.trim(),
    onError: ({ code }) => code === 'datafeed',
  }));
  // @ts-expect-error no datafeed
  useChart(host, () => ({ symbol: 'AAPL', interval: '1h' }));
  // @ts-expect-error case matters
  useChart(host, () => ({ symbol: 'AAPL', interval: '1H', datafeed }));
  // @ts-expect-error a list of modules is no function
  useChart(host, { ...base, modules: [volume()] });
  const mine = localSaved('ann', 'main');
  useChart(host, () => ({ ...base, saved: mine.saved, onSave: mine.save, barWidth: mine.last?.barWidth }));
  useChart(host, () => ({ ...base, modules: [realVolume()], saved: mine.saved }));
  // @ts-expect-error a number is no text of a chart
  useChart(host, () => ({ ...base, saved: 5 }));
}

export function modules() {
  const { chart, state } = useChart(host, () => ({ ...base, modules: [volume()] }));
  chart.value?.modules.volume?.update({ height: 0.3 });
  void state.value?.symbol.trim();
  // @ts-expect-error not enabled
  void chart.value?.modules.orders;
  // @ts-expect-error no price is in it
  void state.value?.price;
  // @ts-expect-error only the chart writes it
  chart.value = null;
  const any: Readonly<ShallowRef<Chart | null>> = chart;
  void any;

  const several = [volume(), orders()];
  useChart(host, () => ({ ...base, modules: several })).chart.value?.modules.orders?.place(1);
  useChart(host, () => ({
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
  useChart(host, () => ({
    ...base,
    modules: [
      () => files.volume().then((m) => m.volume()),
      { title: 'Orders', load: () => files.orders().then((m) => m.orders()) },
    ],
  })).chart.value?.modules.orders?.place(1);
  // One that is there only sometimes.
  useChart<Volume | Orders>(host, () => ({ ...base, modules: [volume()] })).chart.value?.modules.orders?.place(1);
  void useChart(host, () => ({ ...base, modules: [volume()] }))
    .chart.value?.ready()
    .then((modules) => modules.volume.update({}));
}

/** A composable of the app around it. */
export function useMine(getOptions: () => ChartOptions) {
  return useChart(host, getOptions);
}

const Deposit = defineComponent(
  (props: { chart: CustomChart }) => {
    const state: Readonly<ShallowRef<ChartState>> = useChartState(props.chart);
    return () => h('button', { onClick: props.chart.close }, state.value.symbol);
  },
  { props: ['chart'] },
);

export function withContent() {
  const { content, Outlet } = useChartContent(Deposit);
  const modules = [customDialog({ name: 'deposit', title: 'Deposit', content })];
  useChart(host, () => ({ ...base, modules })).chart.value?.modules.deposit?.open();
  return () => h(Outlet);
}
