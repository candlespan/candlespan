import type { ModuleEntry } from '@candlespan/core';
import { candles, chartType, heikinAshi, line } from '@candlespan/chart-types';
import { compare } from '@candlespan/compare';
import { drawings, horizontalLine, rectangle, trendLine } from '@candlespan/drawings';
import { ema, indicators, macd, rsi, sma } from '@candlespan/indicators';
import { chartSettings } from '@candlespan/toolbar/chart-settings';
import { intervalMenu } from '@candlespan/toolbar/interval-menu';
import { more } from '@candlespan/toolbar/more';
import { navigation } from '@candlespan/toolbar/navigation';
import { priceScale } from '@candlespan/chart-types/scales';
import { symbolSearch } from '@candlespan/toolbar/symbol-search';
import { volume } from '@candlespan/indicators/volume';
import { search } from '../made-up-exchange.ts';

/** What each chart can do. Every chart gets modules of its own, and only `linked` is the same for all. */
export const createModules = (): ModuleEntry[] => [
  symbolSearch({ search }),
  intervalMenu({ favorites: ['5s', '15s', '30s', '1m'] }),
  chartType({ available: [candles, line, heikinAshi] }),
  indicators({ available: [sma, ema, rsi, macd] }),
  drawings({ available: [trendLine, horizontalLine, rectangle] }),
  compare({ search }),
  priceScale(),
  navigation(),
  volume(),
  chartSettings(),
  // The buttons that do not fit into the row go into a list "More", the last ones first.
  more(),
];
