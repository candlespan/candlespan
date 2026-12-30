import { createChart, type Datafeed } from '../../src/index.ts';
import { alerts, type AlertSource } from '../../src/alerts.ts';

declare const box: HTMLElement, datafeed: Datafeed;

/** A plain list is enough. */
const source: AlertSource = {
  getAlerts: () => ({ alerts: [{ id: '1', symbolId: 'S', rule: { kind: 'price', price: 3, when: 'up' } }] }),
};
const chart = createChart(box, { symbol: 'S', interval: '1D', datafeed, modules: [alerts({ source })] });
const api = chart.modules.alerts!;
api.now.all[0]!.fired satisfies { readonly time: number; readonly price: number } | null;
api.update({ source: null });
export const stop: () => void = api.watch(() => {});

alerts({
  source,
  available: ['up'],
  channels: { mail: 'Email' },
  plus: true,
  controls: false,
  color: 'red',
  form: ({ element, fields, save, close }) =>
    element.addEventListener('click', () => void save({ ...fields, text: 'x' }).then(close)),
  onFire: ({ fired }) => fired.price satisfies number,
});
// @ts-expect-error no such condition
alerts({ available: ['above'] });

alerts({
  source: {
    // @ts-expect-error the ticker is no id
    getAlerts: () => ({ alerts: [{ id: '1', symbol: 'S', rule: { kind: 'price', price: 3, when: 'up' } }] }),
  },
});
// @ts-expect-error nobody but the source says that one has fired
api.now.all[0]!.fired = null;
