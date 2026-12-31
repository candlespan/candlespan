import { reasonOf } from '../reason-of.ts';
import { isObject } from '../tell-page.ts';
import { readDate } from '../time/hours.ts';
import type { ChartEvent } from './types.ts';

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isAbove0 = (value: unknown) => isNumber(value) && value > 0;
const isTime = (value: unknown) => Number.isInteger(value) && !Number.isNaN(new Date(value as number).getTime());

export interface Limits {
  /** Missing: any, as in a list for several symbols. */
  readonly symbolId?: string | undefined;
  /** Missing: any kind, because a list can have some that are not shown now. */
  readonly available?: readonly string[] | undefined;
}

/** A frozen copy. Throws the reason why it cannot be shown. A kind of the page has the fields of news. */
export function readEvent(raw: unknown, { symbolId, available }: Limits): ChartEvent {
  const need = (isRight: boolean, reason: string) => {
    if (!isRight) {
      throw new TypeError(reason);
    }
  };
  need(isObject(raw), `expected an event, got ${reasonOf(raw)}`);
  // Read once: what is checked is what is shown.
  const event = { ...(raw as Record<string, unknown>) };
  const { id, kind, time, detail } = event;
  need(isText(id), '"id" must be a text');
  need(isText(event.symbolId), '"symbolId" must be a text');
  need(isText(kind), '"kind" must be a text');
  if (symbolId !== undefined) {
    need(event.symbolId === symbolId, `it is about "${String(event.symbolId)}", and "${symbolId}" was asked for`);
  }
  if (available) {
    need(available.includes(kind as string), `its kind "${String(kind)}" is not in "available"`);
  }
  if (kind === 'trade') {
    need(isTime(time), '"time" of a trade must be in whole Unix milliseconds');
  } else if (!(kind === 'earnings' && time === null)) {
    need(
      isTime(time) || readDate(time) !== null,
      '"time" must be in whole Unix milliseconds, or a day such as "2026-03-17"',
    );
  }
  if (kind === 'trade') {
    const quantity = isObject(event.quantity)
      ? { ...(event.quantity as { units: unknown; unit: unknown }) }
      : { units: null, unit: null };
    need(event.side === 'buy' || event.side === 'sell', '"side" must be "buy" or "sell"');
    need(isAbove0(quantity.units) && isText(quantity.unit), '"quantity" must have "units" above 0 and a "unit"');
    need(isNumber(event.price), '"price" must be a number');
    need(event.chartPrice == null || isNumber(event.chartPrice), '"chartPrice" must be a number or null');
    event.quantity = Object.freeze(quantity);
  } else if (kind === 'dividend') {
    need(isNumber(event.amount), '"amount" must be a number');
    need(isText(event.currency), '"currency" must be a text');
  } else if (kind === 'split') {
    need(isAbove0(event.before) && isAbove0(event.after), '"before" and "after" must be above 0');
  } else {
    // Earnings, news and all kinds of the page.
    need(
      kind === 'earnings' ? isText(event.period) : isText(event.title),
      `"${kind === 'earnings' ? 'period' : 'title'}" must be a text`,
    );
    need(detail === undefined || typeof detail === 'string', '"detail" must be a text');
  }
  return Object.freeze(event) as unknown as ChartEvent;
}

/** What `readEvents` has given. Such a list is not read again. */
const known = /* @__PURE__ */ new WeakSet<object>();

/** All of them, or a throw: a part of a list would look like all of it. */
export function readEvents(raw: unknown, limits: Limits, name: string): readonly ChartEvent[] {
  if (!Array.isArray(raw)) {
    throw new TypeError(`${name} must be a list of events, got ${reasonOf(raw)}`);
  }
  if (known.has(raw)) {
    return raw as readonly ChartEvent[];
  }
  const keys = new Set<string>();
  const events = raw.map((each, i) => {
    try {
      const event = readEvent(each, limits);
      const key = JSON.stringify([event.symbolId, event.id]);
      if (keys.has(key)) {
        throw new TypeError(`there is another one with the id "${event.id}"`);
      }
      keys.add(key);
      return event;
    } catch (cause) {
      throw new TypeError(`${name}[${i}]: ${reasonOf(cause)}`, { cause });
    }
  });
  known.add(events);
  return Object.freeze(events);
}
