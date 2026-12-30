import {
  fromTradingViewDatafeed,
  searchFromTradingViewDatafeed,
  type ForeignDatafeed,
} from '../../../src/tradingview.ts';

export const datafeedOf = (existing: ForeignDatafeed) => fromTradingViewDatafeed(existing);
export const searchOf = (existing: Required<ForeignDatafeed>) => searchFromTradingViewDatafeed(existing);
