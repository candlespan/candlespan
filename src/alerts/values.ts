import { reasonOf } from '../reason-of.ts';
import { toTick } from '../scale/price-labels.ts';
import { isSamePrice } from './crossing.ts';
import { isObject } from '../tell-page.ts';
import type { SymbolInfo } from '../types.ts';
import type { NewValue } from './changes.ts';
import { areNames, isNumber } from './read.ts';
import { texts } from './texts.ts';
import type { Alert, AlertChanges, AlertFields, Crossing, NewAlert, PriceRule } from './types.ts';

export type Instrument = Pick<SymbolInfo, 'id' | 'tickSize'>;
/** What the page lets a trader choose. */
export type Allowed = { readonly available: readonly Crossing[]; readonly channels: Readonly<Record<string, string>> };

const wrong = (reason: string) => new TypeError(`alerts: ${reason}`);
const FIELDS = ['rule', 'text', 'paused', 'channels'];

/** The price that this symbol has a step for. */
export const nearest = (price: number, tickSize: number) => toTick(price, tickSize);
export const isOnStep = (price: number, tickSize: number) => isSamePrice(price, nearest(price, tickSize), tickSize);

function readRule(
  { price, when }: Pick<PriceRule, 'price' | 'when'>,
  tickSize: number,
  crossings: readonly Crossing[],
): PriceRule {
  if (!isNumber(price)) {
    throw wrong(`"price" must be a number, got ${reasonOf(price)}`);
  }
  if (!isOnStep(price, tickSize)) {
    throw wrong(
      `the price ${price} is between two steps of ${tickSize}. The nearest one is ${nearest(price, tickSize)}`,
    );
  }
  if (!crossings.includes(when)) {
    throw wrong(`"when" must be one of ${crossings.map((each) => `'${each}'`).join(', ')}`);
  }
  return { kind: 'price', price: nearest(price, tickSize), when };
}

function readRest<Rest extends Pick<AlertFields, 'text' | 'channels'>>(rest: Rest, names: readonly string[]): Rest {
  if (typeof rest.text !== 'string') {
    throw wrong('"text" must be a text');
  }
  if (!areNames(rest.channels)) {
    throw wrong('"channels" must be a list of different names');
  }
  const unknown = rest.channels.find((each) => !names.includes(each));
  if (unknown !== undefined) {
    throw wrong(`"channels" of the options has no "${unknown}"`);
  }
  return rest;
}

/** `symbol`: of the chart. A price is only as good as the bars that it was read from. */
export function readNew(
  alert: NewAlert,
  symbol: Instrument | undefined,
  { available, channels: named }: Allowed,
): NewValue {
  // Nothing that the page has left out, not even by code.
  if (!available.length) {
    throw new Error(texts.readOnly);
  }
  if (!isObject(alert)) {
    throw wrong('expected { symbolId, price }');
  }
  const { symbolId, price, when = available[0]!, text = '', paused = false, channels = [] } = alert;
  if (typeof paused !== 'boolean') {
    throw wrong('"paused" must be true or false');
  }
  if (!symbol || symbolId !== symbol.id) {
    throw new Error(texts.otherSymbol);
  }
  return {
    ...readRest({ text, channels: [...channels] }, Object.keys(named)),
    symbolId,
    rule: readRule({ price, when }, symbol.tickSize, available),
    paused,
    tickSize: symbol.tickSize,
  };
}

/** Another symbol than that of the chart can be paused and removed, but its price cannot be changed. */
export function readChanges(
  item: Alert,
  changes: AlertChanges,
  symbol: Instrument | undefined,
  { available, channels: named }: Allowed,
): AlertChanges {
  const other = Object.keys(isObject(changes) ? changes : { nothing: 0 }).find((key) => !FIELDS.includes(key));
  if (other) {
    throw wrong(`"${other}" cannot be changed, only ${FIELDS.join(', ')}`);
  }
  const { rule = item.rule, text = item.text, paused = item.paused, channels = item.channels } = changes;
  if (typeof paused !== 'boolean') {
    throw wrong('"paused" must be true or false');
  }
  const isSame = rule.price === item.rule.price && rule.when === item.rule.when;
  if (!isSame && item.symbolId !== symbol?.id) {
    throw new Error(texts.otherSymbol);
  }
  return {
    ...readRest({ text, channels: [...channels] }, [...Object.keys(named), ...item.channels]),
    paused,
    rule: isSame ? item.rule : readRule(rule, symbol!.tickSize, [...available, item.rule.when]),
  };
}
