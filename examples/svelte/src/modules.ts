import { dark, theme } from '@candlespan/core/theme';
import { volume } from '@candlespan/indicators/volume';

/** Made once, outside of the components: the chart compares modules by identity, and a new one starts from the beginning. */
export const modules = [
  theme({ ...dark, up: '#2dd4bf', down: '#fb7185' }), // your own colors
  volume(),
  // The prices do not wait for it. `initial` is for a trader who has never changed the list.
  () =>
    import('@candlespan/indicators').then(({ ema, indicators, macd, rsi, sma }) =>
      indicators({ available: [sma, ema, rsi, macd], initial: [{ id: 'sma', inputs: { length: 50 } }] }),
    ),
];
