import { createChart, type Datafeed, type SymbolInfo, type TradingHours } from '../../src/index.ts';
import { marketInfo, type Fact, type MarketHours, type MarketInfo, type MarketSource } from '../../src/market-info.ts';

declare const box: HTMLElement, place: HTMLElement, datafeed: Datafeed;
declare const source: MarketSource;

export const everyTradingHoursFits: (hours: TradingHours) => MarketHours = (hours) => hours;
export const plainObject = marketInfo({
  source: { info: () => ({}) },
  place,
  without: ['hours', 'step'],
  again: 60_000,
});
const chart = createChart(box, { symbol: 'ACME', interval: '1h', datafeed, modules: [plainObject] });
chart.modules.marketInfo?.now.state?.next?.time satisfies number | undefined;
chart.modules.marketInfo?.update({ source, notice: undefined });
// @ts-expect-error without a class there is nothing to show
marketInfo({});
// @ts-expect-error a row of ours goes by its id, not by the text on the screen
marketInfo({ source, without: ['Price step'] });
// @ts-expect-error the clock of a test stays
chart.modules.marketInfo?.update({ clock: undefined });
// @ts-expect-error a phase without the main session
export const noMain: MarketHours = { week: { mon: { before: ['04:00-09:30'] } } };
// @ts-expect-error a day that is not one: it would be closed
export const monday: MarketHours = { week: { monday: ['09:30-16:00'] } };
// @ts-expect-error "open" needs to say how long it counts
export const open: MarketInfo = { status: { state: 'open' } };
// @ts-expect-error the row needs a value, and null says that nobody knows it
export const noValue: Fact = { label: 'Margin' };
// @ts-expect-error phases and names of days are only for the class
export const phases: SymbolInfo['hours'] = { week: { mon: { main: ['09:30-16:00'] } } };
