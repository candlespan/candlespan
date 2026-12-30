import type { SymbolInfo } from '../types.ts';
import type { Reason } from './here.ts';
import type { Alert, AlertsNow, Crossing } from './types.ts';
import type { Words } from './words.ts';

/** What the dialog shows, as it is now. */
export interface Board {
  readonly now: AlertsNow;
  readonly words: Words;
  /** Of the chart, with bars. */
  readonly symbol: Pick<SymbolInfo, 'id' | 'name' | 'tickSize'> | null;
  /** The last price on the chart. */
  readonly last: number | null;
  /** The source can save, and answers. */
  readonly canWrite: boolean;
  /** Only this page watches. */
  readonly isHere: boolean;
  readonly available: readonly Crossing[];
  readonly channels: Readonly<Record<string, string>>;
  reasonOf(alert: Alert): Reason;
}

/** The name on the chart, and of all others what the source calls them. */
export const symbolName = (id: string, { symbol }: Pick<Board, 'symbol'>) => (symbol?.id === id ? symbol.name : id);

/** The price step of its symbol: of the chart if it shows that one, since a step can change. Else what the alert says. */
export const tickOf = (
  { symbolId, tickSize }: Pick<Alert, 'symbolId' | 'tickSize'>,
  { symbol }: Pick<Board, 'symbol'>,
) => (symbol?.id === symbolId ? symbol.tickSize : tickSize);

export type Section = 'active' | 'paused' | 'fired';

/** By symbol and price, and those that have fired with the last one first. */
export function sectionsOf(all: readonly Alert[]): Readonly<Record<Section, readonly Alert[]>> {
  const byPlace = [...all].sort((a, b) =>
    a.symbolId < b.symbolId ? -1 : a.symbolId > b.symbolId ? 1 : b.rule.price - a.rule.price,
  );
  return {
    active: byPlace.filter(({ fired, paused }) => !fired && !paused),
    paused: byPlace.filter(({ fired, paused }) => !fired && paused),
    fired: all.filter(({ fired }) => fired).sort((a, b) => b.fired!.time - a.fired!.time),
  };
}
