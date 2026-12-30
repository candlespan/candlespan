// The React component, written as an app writes it. Checked by `npm run check` and never run: every @ts-expect-error has
// to be an error, and nothing else may be one.
import { useRef, useState } from 'react';
import type { Chart, ChartModule, Datafeed } from '../../src/index.ts';
import { customDialog } from '../../src/custom-dialog.ts';
import { localSaved } from '../../src/storage.ts';
import { volume as realVolume } from '../../src/volume.ts';
import {
  CandlespanChart,
  useChartContent,
  useChartState,
  type CandlespanChartProps,
  type CustomChart,
} from '../../src/react.ts';

declare const datafeed: Datafeed;
const base = { symbol: 'AAPL', interval: '1D', datafeed } as const;

type Volume = ChartModule<'volume', { update(options: { height?: number }): void }>;
type Orders = ChartModule<'orders', { place(price: number): void }>;
declare function volume(): Volume;
declare const files: { volume(): Promise<{ volume(): Volume }>; orders(): Promise<{ orders(): Orders }> };

const anyChart = (chart: Chart | null) => void chart?.reload();
const volumeChart = (chart: Chart<Volume> | null) => void chart;
declare const anyRef: { current: Chart | null };
declare const volumeRef: { current: Chart<Volume> | null };
const inline = { ...base, className: 'chart' };

export const props = [
  <CandlespanChart symbol="AAPL" interval="1h" datafeed={datafeed} />,
  <CandlespanChart {...base} key="a" timezone="UTC" className="chart" style={{ height: 480 }} />,
  <CandlespanChart {...base} onChange={({ symbol }) => symbol.trim()} onError={({ code }) => code === 'datafeed'} />,
  // @ts-expect-error no datafeed
  <CandlespanChart symbol="AAPL" interval="1h" />,
  // @ts-expect-error case matters
  <CandlespanChart {...base} interval="1H" />,
  // @ts-expect-error no such option. Next to a spread, TypeScript does not look.
  <CandlespanChart symbol="AAPL" interval="1h" datafeed={datafeed} timezones="UTC" />,
  // @ts-expect-error the chart is all there is in it
  <CandlespanChart symbol="AAPL" interval="1h" datafeed={datafeed}>
    text
  </CandlespanChart>,
];

export const withoutModules = [
  <CandlespanChart {...base} ref={anyChart} />,
  <CandlespanChart {...base} ref={anyRef} />,
  <CandlespanChart {...base} ref={null} />,
  <CandlespanChart {...base} ref={(chart) => chart?.update({ modules: [volume()] })} />,
  // React 19 calls what a ref returns.
  <CandlespanChart {...base} ref={(chart) => () => chart?.reload()} />,
  // @ts-expect-error it has no volume
  <CandlespanChart {...base} ref={(chart: Chart<Volume> | null) => void chart} />,
  // @ts-expect-error no chart
  <CandlespanChart {...base} ref={{ current: 5 }} />,
];

export const fromElsewhere = [
  <CandlespanChart {...base} modules={[volume()]} ref={anyChart} />,
  <CandlespanChart {...base} modules={[volume()]} ref={anyRef} />,
  <CandlespanChart {...base} modules={[volume()]} ref={volumeRef} />,
  <CandlespanChart {...base} modules={[volume()]} ref={volumeChart} />,
  <CandlespanChart {...base} modules={[volume()]} ref={(chart) => chart?.modules.volume?.update({})} />,
  // @ts-expect-error not enabled
  <CandlespanChart {...base} modules={[volume()]} ref={(chart) => chart?.modules.orders} />,
  <CandlespanChart<Volume | Orders> {...base} modules={[volume()]} ref={(chart) => chart?.modules.orders?.place(1)} />,
];

export const inTheList = [
  <CandlespanChart
    {...inline}
    modules={[
      {
        name: 'logo',
        attach(chart) {
          chart.redraw();
        },
      },
    ]}
    ref={anyChart}
  />,
  <CandlespanChart
    {...inline}
    modules={[
      {
        name: 'logo',
        attach(chart) {
          chart.redraw();
        },
      },
      volume(),
    ]}
    ref={anyRef}
  />,
  <CandlespanChart
    {...inline}
    modules={[
      volume(),
      {
        name: 'logo',
        attach(chart) {
          chart.redraw();
        },
      },
    ]}
    ref={volumeRef}
  />,
  <CandlespanChart
    {...inline}
    modules={[{ name: 'ctx', attach: ({ redraw }) => ({ api: { go: () => redraw() } }) }]}
    ref={(chart) => chart?.modules.ctx?.go()}
  />,
  <CandlespanChart
    {...inline}
    modules={[
      {
        name: 'logo',
        attach(chart) {
          chart.redraw();
        },
      },
      () => files.orders().then((m) => m.orders()),
    ]}
    ref={anyRef}
  />,
  <CandlespanChart
    {...inline}
    modules={[
      {
        name: 'logo',
        attach(chart) {
          chart.redraw();
        },
      },
      volume(),
    ]}
    // @ts-expect-error next to an untyped `attach(chart)` the callback cannot name the modules, and does not have to
    ref={volumeChart}
  />,
];

const lazy = [() => files.volume().then((m) => m.volume()), () => files.orders().then((m) => m.orders())];
export const loaded = [
  <CandlespanChart {...base} modules={lazy} ref={anyChart} />,
  <CandlespanChart
    {...base}
    modules={[() => files.volume().then((m) => m.volume()), () => files.orders().then((m) => m.orders())]}
    ref={anyRef}
  />,
  <CandlespanChart
    {...base}
    modules={[() => files.volume().then((m) => m.volume()), () => files.orders().then((m) => m.orders())]}
    ref={(chart) => {
      chart?.modules.volume?.update({});
      chart?.modules.orders?.place(1);
    }}
  />,
  <CandlespanChart
    {...base}
    modules={[() => files.volume().then((m) => m.volume())]}
    ref={(chart) => void chart?.ready()}
  />,
];

export const titled = [
  <CandlespanChart
    {...base}
    modules={[{ title: 'Volume', load: () => files.volume().then((m) => m.volume()) }]}
    ref={(chart) => chart?.modules.volume?.update({})}
  />,
  <CandlespanChart
    {...base}
    modules={[{ title: 'Volume', load: () => files.volume().then((m) => m.volume()) }]}
    ref={volumeRef}
  />,
  <CandlespanChart
    {...inline}
    modules={[
      {
        name: 'logo',
        attach(chart) {
          chart.redraw();
        },
      },
      { title: 'Orders', load: () => files.orders().then((m) => m.orders()) },
    ]}
    ref={anyRef}
  />,
  // @ts-expect-error without a title
  <CandlespanChart {...base} modules={[{ load: () => files.volume().then((m) => m.volume()) }]} />,
  <CandlespanChart
    {...base}
    modules={[{ title: 'Volume', load: () => files.volume().then((m) => m.volume()) }]}
    // @ts-expect-error not enabled
    ref={(chart) => chart?.modules.orders}
  />,
];

/** The ways to keep the chart, and a component of the app around it. */
export function Panel(props: CandlespanChartProps) {
  const any = useRef<Chart>(null);
  const anyOrNull = useRef<Chart | null>(null);
  const typed = useRef<Chart<Volume>>(null);
  const [, setChart] = useState<Chart | null>(null);
  const [, setTyped] = useState<Chart<Volume> | null>(null);
  typed.current?.modules.volume?.update({ height: 0.3 });
  // @ts-expect-error not enabled
  typed.current?.modules.orders;
  return (
    <>
      <CandlespanChart {...props} ref={any} />
      <CandlespanChart {...base} modules={[volume()]} ref={anyOrNull} />
      <CandlespanChart {...base} modules={[volume()]} ref={typed} />
      <CandlespanChart {...props} ref={setChart} />
      <CandlespanChart {...base} modules={[volume()]} ref={setTyped} />
    </>
  );
}

const mine = localSaved('ann', 'main');
export const saving = [
  <CandlespanChart {...base} saved={mine.saved} onSave={mine.save} barWidth={mine.last?.barWidth} />,
  <CandlespanChart {...base} modules={[realVolume()]} saved={mine.saved} onSave={mine.save} />,
  <CandlespanChart
    {...base}
    modules={[() => import('../../src/volume.ts').then((m) => m.volume())]}
    saved={mine.saved}
    onSave={mine.save}
  />,
  // @ts-expect-error a number is no text of a chart
  <CandlespanChart {...base} saved={5} />,
  // @ts-expect-error it gets what the trader has set, and no number
  <CandlespanChart {...base} onSave={(saved: number) => void saved} />,
];

function Deposit({ chart }: { chart: CustomChart }) {
  // @ts-expect-error only what the state has
  useChartState(chart).price;
  return <button onClick={chart.close}>{useChartState(chart).symbol}</button>;
}

export function WithContent() {
  const [content, portal] = useChartContent((chart) => <Deposit chart={chart} />);
  const [modules] = useState(() => [customDialog({ name: 'deposit', title: 'Deposit', content })]);
  return (
    <>
      <CandlespanChart {...base} modules={modules} />
      {portal}
    </>
  );
}
