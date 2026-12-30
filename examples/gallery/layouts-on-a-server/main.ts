import { createChart } from '@candlespan/core';
import { ema, indicators, rsi, sma } from '@candlespan/indicators';
import { layouts, layoutStore } from '@candlespan/layouts';
import { chartSettings } from '@candlespan/toolbar/chart-settings';
import { more } from '@candlespan/toolbar/more';
import { localLayouts } from '@candlespan/core/storage';
import { volume } from '@candlespan/indicators/volume';
import { createMarket } from '../made-up-market.ts';
import { createServer } from './made-up-server.ts';

const { datafeed } = createMarket({ seed: 5, start: 80 });
const connected = document.querySelector<HTMLInputElement>('#connected')!;
const storage = createServer(() => connected.checked);

async function openDevice(name: string) {
  // `localLayouts` keeps everything in this browser too, so the chart starts at once and works without a connection.
  // Pass the id of your trader. Here each chart plays a device of its own, so it has an id of its own.
  const store = layoutStore({
    here: localLayouts(`demo-${name}`),
    storage,
    // Without a connection the menu tells the trader. This is for your log.
    onError: (error) => console.warn(name, error),
  });

  // A new device waits for the server, 2 s at most. Without this line it starts empty, and the layout comes a moment later.
  await store.ready();

  createChart(document.querySelector('#devices')!.appendChild(document.createElement('div')), {
    ...(store.last('main') ?? { symbol: 'ACME', interval: '5s' }),
    datafeed,
    modules: [
      indicators({ available: [sma, ema, rsi] }),
      volume(),
      chartSettings(),
      layouts({ store, chart: 'main' }),
      more(),
    ],
  });
  // When the trader signs out: `await store.flush()`, destroy the charts, then `store.destroy()`.
}

await openDevice('desk');
await openDevice('phone');
