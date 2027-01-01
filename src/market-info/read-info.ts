import { plain } from '../json.ts';
import { reasonOf } from '../reason-of.ts';
import { isObject } from '../tell-page.ts';
import { readDate } from '../time/hours.ts';
import { checkMarketHours } from './days.ts';
import type { Fact, FactGroup, MarketHours, MarketInfo, MarketStatus } from './types.ts';

/** What was understood of an answer. Null hours: they were told and cannot be read. */
export interface ReadInfo extends Omit<MarketInfo, 'hours'> {
  readonly hours?: MarketHours | null | undefined;
}

const TEXTS = ['description', 'exchange', 'kind', 'base'] as const;
const OURS: readonly unknown[] = ['base', 'currency', 'step'];

/** Beside the page only what a browser shows as a page: no `javascript:`. */
const isWebLink = (link: string) => /^https?:\/\/./i.test(link);

/**
 * A copy with what can be used. `flaw` hears of each part that cannot, and only that part is missing then. Null for an
 * answer that is none.
 */
export function readInfo(raw: unknown, isAnyLink: boolean, flaw: (reason: string) => void): ReadInfo | null {
  if (!isObject(raw)) {
    flaw(`expected an object with what is known, got ${reasonOf(raw)}`);
    return null;
  }
  const given = raw as Record<string, unknown>;
  const read: Record<string, unknown> = {};
  const textIn = (from: object, name: string, path = name): string | undefined => {
    const value = (from as Record<string, unknown>)[name] ?? undefined;
    if (value === undefined || (typeof value === 'string' && value.trim())) {
      return value;
    }
    flaw(`"${path}" is no text`);
    return undefined;
  };
  for (const name of TEXTS) {
    if (name in given) {
      read[name] = textIn(given, name);
    }
  }
  if ('hours' in given) {
    const { hours } = given;
    const reason = hours === null ? null : checkMarketHours(hours);
    if (reason) {
      flaw(`"hours": ${reason}`);
    }
    read.hours = reason ? null : hours ? plain(hours) : undefined;
  }
  if ('status' in given) {
    read.status = readStatus(given.status, textIn, flaw);
  }
  if ('groups' in given) {
    const { groups } = given;
    if (groups != null && !Array.isArray(groups)) {
      flaw('"groups" is no list');
    }
    read.groups = Array.isArray(groups) ? groups.flatMap((group, i) => readGroup(group, `groups[${i}]`)) : undefined;
  }
  return read;

  function readGroup(group: unknown, path: string): FactGroup[] {
    if (!isObject(group)) {
      flaw(`"${path}" is no group`);
      return [];
    }
    const { rows } = group as FactGroup;
    if (rows != null && !Array.isArray(rows)) {
      flaw(`"${path}.rows" is no list`);
    }
    return [
      {
        title: textIn(group, 'title', `${path}.title`),
        text: textIn(group, 'text', `${path}.text`),
        rows: Array.isArray(rows) ? rows.flatMap((row, i) => readFact(row, `${path}.rows[${i}]`)) : [],
      },
    ];
  }

  function readFact(row: unknown, path: string): Fact[] {
    const label = isObject(row) && textIn(row, 'label', `${path}.label`);
    if (!label) {
      flaw(`"${path}" has no label`);
      return [];
    }
    const { value, replaces } = row as Fact;
    const link = textIn(row, 'link', `${path}.link`);
    const isLink = link === undefined || isAnyLink || isWebLink(link);
    if (!isLink) {
      flaw(`"${path}.link" must begin with https: or http:, got "${link}"`);
    }
    if (replaces != null && !OURS.includes(replaces)) {
      flaw(`"${path}.replaces" is no row of ours`);
    }
    if (!isValue(value)) {
      flaw(`"${path}.value" is no text, number, date or null`);
    }
    return [
      {
        label,
        value: !isValue(value) ? null : value instanceof Date ? new Date(value) : value,
        unit: textIn(row, 'unit', `${path}.unit`),
        detail: textIn(row, 'detail', `${path}.detail`),
        link: isLink ? link : undefined,
        replaces: OURS.includes(replaces) ? replaces : undefined,
      },
    ];
  }
}

function isValue(value: unknown): value is Fact['value'] {
  if (value === null || typeof value === 'string') {
    return true;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (!isObject(value)) {
    return false;
  }
  return value instanceof Date ? !Number.isNaN(value.getTime()) : 'day' in value && readDate(value.day) !== null;
}

/** Undefined for one that cannot be read: then nobody has said that nothing is special. */
function readStatus(
  status: unknown,
  textIn: (from: object, name: string, path: string) => string | undefined,
  flaw: (reason: string) => void,
): MarketStatus | null | undefined {
  if (status === undefined || status === null) {
    return status;
  }
  const { state, until, closes, back } = (isObject(status) ? status : {}) as Record<string, unknown>;
  const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
  const moment = (value: unknown, name: string) => {
    // One that no calendar has cannot be written.
    if (value == null || (isTime(value) && !Number.isNaN(new Date(value).getTime()))) {
      return value ?? undefined;
    }
    flaw(`"status.${name}" is no time in milliseconds`);
    return undefined;
  };
  if (state === 'open' && isTime(until)) {
    return {
      state,
      until,
      closes: moment(closes, 'closes'),
      reason: textIn(status as object, 'reason', 'status.reason'),
    };
  }
  if (state === 'halted' || state === 'closed') {
    return { state, back: moment(back, 'back'), reason: textIn(status as object, 'reason', 'status.reason') };
  }
  flaw(
    state === 'open'
      ? '"status.until" has to say how long "open" counts'
      : '"status.state" must be "open", "halted" or "closed"',
  );
  return undefined;
}
