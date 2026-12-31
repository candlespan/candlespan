import { createChart } from '@candlespan/core';
import { ema, indicators, rsi } from '@candlespan/indicators';
import { volumeStudies } from '@candlespan/indicators/volume-studies';
import { volume } from '@candlespan/indicators/volume';
import { createMarket } from '../made-up-market.ts';

const { datafeed } = createMarket({ seed: 23, start: 100, interval: '5m' });

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5m',
  datafeed,
  modules: [
    volume(),
    // Not needed. With it a trader finds the profile in the menu of the indicators, and without it there is a button.
    indicators({ available: [ema, rsi] }),
    // Alone this is enough: it counts with the volume of your bars.
    volumeStudies({ defaults: { width: 30 } }),
  ],
});

// Your page can read what the chart shows, for example to write the busiest price somewhere else.
const studies = chart.modules.volumeStudies;
const [profile] = studies?.active ?? [];
if (studies && profile) {
  studies.watchValues(profile, (values) => {
    const point = values && 'profiles' in values && values.profiles[0]?.point;
    if (point) {
      console.log(`Most was traded from ${point.low} to ${point.high}`);
    }
  });
}
