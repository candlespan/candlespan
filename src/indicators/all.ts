import { ema, macd, rsi, sma } from './built-in.ts';
import { alligator, aroon, aroonOscillator, bearPower, bullPower, chandelierExit, vortex } from './direction.ts';
import { ichimoku } from './ichimoku.ts';
import { cci, stochastic, williamsR } from './momentum.ts';
import {
  accumulationDistribution,
  chaikinMoneyFlow,
  chaikinOscillator,
  easeOfMovement,
  forceIndex,
  priceVolumeTrend,
  volumeOscillator,
} from './money-flow.ts';
import { dema, hma, lsma, smma, tema, wma } from './more-averages.ts';
import {
  awesomeOscillator,
  balanceOfPower,
  chandeMomentum,
  connorsRsi,
  detrendedPrice,
  fisherTransform,
  stochasticRsi,
  trueStrength,
  ultimateOscillator,
} from './oscillators.ts';
import { alma, averagePrice, kama, vwma } from './other-averages.ts';
import { pivotPoints } from './pivot-points.ts';
import { coppock, kst, momentum, ppo, roc, trix } from './rates.ts';
import {
  bandwidth,
  choppiness,
  envelopes,
  historicalVolatility,
  massIndex,
  percentB,
  standardDeviation,
  ulcerIndex,
} from './spread.ts';
import { fractals, zigzag } from './swings.ts';
import { mfi, obv } from './traded.ts';
import { adx, parabolicSar, supertrend } from './trend.ts';
import { atr, bollingerBands, donchianChannels, keltnerChannels } from './volatility.ts';
import { vwap } from './vwap.ts';

/** All of ours, for `available`. Your page then contains all of them, and otherwise only those that it names. */
export const builtIn = [
  // The rows are the headings of the menu.
  sma,
  ema,
  wma,
  hma,
  vwma,
  smma,
  kama,
  dema,
  tema,
  lsma,
  alma,
  averagePrice,
  ichimoku,
  adx,
  supertrend,
  parabolicSar,
  pivotPoints,
  zigzag,
  alligator,
  aroon,
  aroonOscillator,
  vortex,
  bullPower,
  bearPower,
  chandelierExit,
  fractals,
  bollingerBands,
  atr,
  keltnerChannels,
  donchianChannels,
  envelopes,
  percentB,
  bandwidth,
  standardDeviation,
  historicalVolatility,
  choppiness,
  massIndex,
  ulcerIndex,
  rsi,
  macd,
  stochastic,
  cci,
  williamsR,
  stochasticRsi,
  momentum,
  roc,
  trix,
  awesomeOscillator,
  ppo,
  trueStrength,
  ultimateOscillator,
  detrendedPrice,
  chandeMomentum,
  connorsRsi,
  coppock,
  kst,
  fisherTransform,
  balanceOfPower,
  vwap,
  obv,
  mfi,
  accumulationDistribution,
  chaikinMoneyFlow,
  chaikinOscillator,
  forceIndex,
  easeOfMovement,
  volumeOscillator,
  priceVolumeTrend,
] as const;
