import { systemClock } from './clock.ts';
import { canPaint } from './controls/contrast.ts';
import { attachEvents } from './events/attach.ts';
import { readNames, readOptions, type AnyOptions } from './events/options.ts';
import type { EventOptions, EventsApi, EventSettings, Standard } from './events/types.ts';
import type { ChartModule } from './module-types.ts';

export type * from './events/types.ts';
export type { ChartModule } from './module-types.ts';

/**
 * Trades, dividends, earnings, splits, news and kinds of your own at the bars of the chart. Throws a `TypeError` for a wrong option.
 */
export function events(
  options: EventOptions & { available?: undefined },
): ChartModule<'events', EventsApi, EventSettings<Standard>>;
export function events<const K extends string>(
  options: { available: readonly K[] } & Omit<EventOptions<NoInfer<K>>, 'available'>,
): ChartModule<'events', EventsApi<K>, EventSettings<K>>;
export function events(first: unknown): ChartModule<'events', any, any> {
  const initial = readOptions({}, first as AnyOptions);
  return {
    name: 'events',
    settings: { hidden: { default: initial.options.hidden, read: (value: unknown) => readNames(value, 'hidden') } },
    attach: (chart) => attachEvents(chart, initial, { clock: systemClock, today: Date.now, canPaint }),
  };
}
