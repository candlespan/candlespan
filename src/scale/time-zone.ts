// Every zone changes its offset on a quarter hour, but not every zone on a full UTC hour.
const SLOT = 900_000;
const DAY = 86_400_000;
/** In slots, from a whole multiple of 7 days. No zone changes its offset and goes back within such a week. */
const WEEK = (7 * DAY) / SLOT;

// Kept, because somebody can take both names away after this file has been read.
const { DateTimeFormat } = Intl;
const { UTC } = Date;

interface Zone {
  format: Intl.DateTimeFormat;
  offsets: Map<number, number>;
}

const zones = new Map<string, Zone>();

function offsetAt(time: number, timezone: string): number {
  if (timezone === 'UTC') {
    return 0;
  }
  let zone = zones.get(timezone);
  if (!zone) {
    const format = new DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    zones.set(timezone, (zone = { format, offsets: new Map() }));
  }
  const slot = Math.floor(time / SLOT);
  const week = Math.floor(slot / WEEK) * WEEK;
  const offset = inSlot(week, zone);
  return offset === inSlot(week + WEEK, zone) ? offset : inSlot(slot, zone);
}

/** Asks the browser, which is slow, so what it has said is kept. */
function inSlot(slot: number, { format, offsets }: Zone): number {
  let offset = offsets.get(slot);
  if (offset === undefined) {
    const parts: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {};
    for (const { type, value } of format.formatToParts(slot * SLOT)) {
      parts[type] = Number(value);
    }
    const { year, month, day, hour, minute, second } = parts;
    offset = UTC(year!, month! - 1, day, hour, minute, second) - slot * SLOT;
    offsets.set(slot, offset);
  }
  return offset;
}

/** Shifts the time so that getUTC* reads the local time of the zone. */
export function toZoned(time: number, timezone: string): number {
  return time + offsetAt(time, timezone);
}

/** Inverse of toZoned. A skipped local time moves forward, a repeated one gives the earlier instant. */
export function fromZoned(local: number, timezone: string): number {
  const before = offsetAt(local - DAY, timezone);
  if (offsetAt(local - before, timezone) === before) {
    return local - before;
  }
  const after = offsetAt(local + DAY, timezone);
  // Neither offset fits a skipped time, and the earlier one lands after the gap.
  return offsetAt(local - after, timezone) === after ? local - after : local - before;
}
