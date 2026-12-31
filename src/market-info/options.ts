import { systemClock, type Clock } from '../clock.ts';
import { isElement } from '../controls/place.ts';
import { isObject } from '../tell-page.ts';
import type { MarketInfoOptions, MarketSource } from './types.ts';

export type LiveOptions = Omit<MarketInfoOptions, 'clock'>;
export interface Settings
  extends Required<Omit<LiveOptions, 'pinned' | 'onLink'>>, Pick<LiveOptions, 'pinned' | 'onLink'> {}

const KNOWN = ['source', 'place', 'controls', 'notice', 'without', 'pinned', 'again', 'onLink'];
const PARTS = ['state', 'hours', 'base', 'currency', 'step'];

const wrong = (reason: string) => new TypeError(`marketInfo: ${reason}`);

/** `current` with `changes`, where undefined is the default. Throws for a wrong one. */
export function settingsWith(current: Partial<LiveOptions>, changes: Partial<LiveOptions>): Settings {
  if (!isObject(changes)) {
    throw wrong('options must be an object');
  }
  const unknown = Object.keys(changes).find((key) => !KNOWN.includes(key));
  if (unknown !== undefined) {
    throw wrong(`unknown option "${unknown}"`);
  }
  const {
    source,
    place = 'side',
    controls = true,
    notice = true,
    without = [],
    pinned,
    again = 300_000,
    onLink,
  } = { ...current, ...changes };
  if (!isObject(source) || typeof (source as Partial<MarketSource>).info !== 'function') {
    throw wrong('"source" must be an object with an "info" method');
  }
  if (place !== 'side' && !isElement(place)) {
    throw wrong('"place" must be "side" or an element of the page');
  }
  if (typeof controls !== 'boolean') {
    throw wrong('"controls" must be true or false');
  }
  if (typeof notice !== 'boolean') {
    throw wrong('"notice" must be true or false');
  }
  if (!Array.isArray(without) || without.some((part) => !PARTS.includes(part))) {
    throw wrong(`"without" must be a list of ${PARTS.join(', ')}`);
  }
  if (pinned !== undefined && typeof pinned !== 'string' && !isElement(pinned)) {
    throw wrong('"pinned" must be a text or an element of the page');
  }
  if (typeof again !== 'number' || !(again >= 0 && again < Infinity)) {
    throw wrong(`"again" must be a number of milliseconds, got ${String(again)}`);
  }
  if (onLink !== undefined && typeof onLink !== 'function') {
    throw wrong('"onLink" must be a function');
  }
  return { source, place, controls, notice, without, pinned, again, onLink };
}

/** The clock on the wall: a session begins at a time and not after one. */
export const wallClock: Clock = { now: () => Date.now(), after: systemClock.after };

export function clockOf({ clock = wallClock }: Pick<MarketInfoOptions, 'clock'>): Clock {
  if (!isObject(clock) || typeof clock.now !== 'function' || typeof clock.after !== 'function') {
    throw wrong('"clock" must have "now" and "after"');
  }
  return clock;
}
