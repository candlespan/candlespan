import { isInterval } from '../interval.ts';
import { reasonOf } from '../reason-of.ts';
import { isObject } from '../tell-page.ts';
import type { Alert, AlertBar, Crossing } from './types.ts';

export const CROSSINGS: readonly Crossing[] = ['reaches', 'up', 'down'];

export const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
export const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isRevision = (value: unknown) => value === undefined || (Number.isSafeInteger(value) && (value as number) >= 0);
const isTime = (value: unknown) => Number.isInteger(value) && !Number.isNaN(new Date(value as number).getTime());

/** Different names. */
export const areNames = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every(isText) && new Set(value).size === value.length;

const need = (isRight: boolean, reason: string) => {
  if (!isRight) {
    throw new TypeError(reason);
  }
};

/** A frozen copy with all of its fields. Throws the reason why it cannot be shown. */
export function readAlert(raw: unknown): Alert {
  need(isObject(raw), `expected an alert, got ${reasonOf(raw)}`);
  // Read once: what is checked is what is shown. Null is what a database has for "missing".
  const { id, symbolId, rule, rev, tickSize, bar, text, paused, channels, fired } = raw as Record<string, unknown>;
  const { kind, price, when } = (isObject(rule) ? rule : {}) as Record<string, unknown>;
  const [message, isPaused, names, revision, step] = [
    text ?? '',
    paused ?? false,
    channels ?? [],
    rev ?? undefined,
    tickSize ?? undefined,
  ];
  need(isText(id), '"id" must be a text');
  need(isText(symbolId), '"symbolId" must be a text');
  need(
    kind === 'price' && isNumber(price) && CROSSINGS.includes(when as Crossing),
    `"rule" must be { kind: 'price', price, when: ${CROSSINGS.map((each) => `'${each}'`).join(' | ')} }`,
  );
  need(typeof message === 'string', '"text" must be a text');
  need(typeof isPaused === 'boolean', '"paused" must be true or false');
  need(areNames(names), '"channels" must be a list of different names');
  need(isRevision(revision), '"rev" must be a whole number from 0 on');
  need(step === undefined || (isNumber(step) && step > 0), '"tickSize" must be a number above 0');
  const then = (isObject(bar) ? { ...bar } : undefined) as AlertBar | undefined;
  need(
    bar == null || (!!then && isNumber(then.time) && isNumber(then.open) && isInterval(then.interval)),
    '"bar" must be { time, interval, open }',
  );
  let hit: Alert['fired'] = null;
  if (fired != null) {
    const { time, price: at } = (isObject(fired) ? fired : {}) as Record<string, unknown>;
    need(isTime(time) && isNumber(at), '"fired" must have a "time" in whole Unix milliseconds and a "price"');
    hit = Object.freeze({ time: time as number, price: at as number });
  }
  return Object.freeze({
    id: id as string,
    symbolId: symbolId as string,
    text: message as string,
    fired: hit,
    rule: Object.freeze({ kind: 'price' as const, price: price as number, when: when as Crossing }),
    // One that has fired waits for nothing.
    paused: (isPaused as boolean) && !hit,
    channels: Object.freeze([...(names as readonly string[])]),
    ...(revision !== undefined && { rev: revision as number }),
    ...(step !== undefined && { tickSize: step as number }),
    ...(then && { bar: Object.freeze({ time: then.time, interval: then.interval, open: then.open }) }),
  });
}

export interface ReadList {
  readonly alerts: readonly Alert[];
  readonly rev: number | undefined;
}

/** All of them, or a throw: a part of a list would look like all of it. */
export function readList(raw: unknown): ReadList {
  const { alerts, rev } = (isObject(raw) ? raw : {}) as Record<string, unknown>;
  if (!Array.isArray(alerts)) {
    throw new TypeError('expected { alerts } with a list');
  }
  need(isRevision(rev ?? undefined), '"rev" of the list must be a whole number from 0 on');
  const ids = new Set<string>();
  const read = alerts.map((each, i) => {
    try {
      const alert = readAlert(each);
      need(!ids.has(alert.id), `there is another one with the id "${alert.id}"`);
      ids.add(alert.id);
      return alert;
    } catch (cause) {
      throw new TypeError(`alerts[${i}]: ${reasonOf(cause)}`, { cause });
    }
  });
  return { alerts: Object.freeze(read), rev: (rev ?? undefined) as number | undefined };
}
