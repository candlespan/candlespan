import type { Bar } from '@candlespan/core';

// Reads a small part of CSV and says exactly what is wrong. A file has a header, a comma between two cells, and one bar in each line, the
// oldest one first. Numbers are written as 100 or 100.25. There are no quotes, so no cell can have a comma in it.

/** Of the file, in bytes. About 40,000 bars. */
export const LARGEST = 2_000_000;

/** What the numbers in the column "time" count since 1970, in UTC. You have to know it: the code does not guess. */
export type Unit = 'milliseconds' | 'seconds';

export interface Rows {
  readonly bars: readonly Bar[];
  /** Of the most exact price in the file. The chart rounds what it writes to the smallest step of a price. */
  readonly decimals: number;
}

const NEEDED = ['time', 'open', 'high', 'low', 'close'];
const KNOWN = [...NEEDED, 'volume'];
const NUMBER = /^-?\d+(\.\d+)?$/;

/** Without the end of a very long cell. */
const shown = (cell: string) => `"${cell.length > 30 ? `${cell.slice(0, 30)}…` : cell}"`;
export const utc = (time: number) =>
  new Date(time)
    .toISOString()
    .replace('T', ' ')
    .replace(/(:00)?\.000Z$/, ' UTC');

function columnsOf(header: string): string[] {
  const other = header.includes(';') ? 'semicolons' : header.includes('\t') ? 'tabs' : '';
  if (other) {
    throw new Error(
      `Line 1: there are ${other} between the cells. Save the file with commas, and with a point in numbers such as 100.25.`,
    );
  }
  const columns = header.split(',').map((name) => name.trim().toLowerCase());
  for (const [i, name] of columns.entries()) {
    if (!KNOWN.includes(name)) {
      throw new Error(
        `Line 1, column ${i + 1}: ${shown(name)} is not a known name. The names are ${KNOWN.join(', ')}.`,
      );
    }
    if (columns.indexOf(name) < i) {
      throw new Error(`Line 1, column ${i + 1}: "${name}" is there twice.`);
    }
  }
  const missing = NEEDED.find((name) => !columns.includes(name));
  if (missing) {
    throw new Error(`Line 1: the column "${missing}" is missing.`);
  }
  return columns;
}

function numberOf(cell: string, place: string): number {
  // Without this line a blank cell would be a price of 0, because Number('') is 0.
  if (!cell) {
    throw new Error(`${place}: the cell is blank.`);
  }
  if (/^\d(\.\d+)?e\+?\d+$/i.test(cell)) {
    throw new Error(
      `${place}: ${shown(cell)} has lost its last digits. In a spreadsheet, show this column as a number without decimals before you save.`,
    );
  }
  const value = Number(cell);
  if (!NUMBER.test(cell) || !Number.isFinite(value)) {
    throw new Error(`${place}: ${shown(cell)} is not a number such as 100 or 100.25.`);
  }
  return value;
}

/** Milliseconds have three digits more than seconds, so with the wrong unit a time is in 1970 or far in the future. */
function timeOf(cell: string, place: string, unit: Unit): number {
  const value = numberOf(cell, place);
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${place}: ${shown(cell)} is not a whole number.`);
  }
  if (unit === 'milliseconds' && Math.abs(value) < 1e11) {
    throw new Error(
      `${place}: ${value} milliseconds are ${utc(value)}. If the file has seconds, tick "Times are in seconds".`,
    );
  }
  if (unit === 'milliseconds' && Math.abs(value) > 1e13) {
    throw new Error(`${place}: ${value} is too large for milliseconds.`);
  }
  if (unit === 'seconds' && Math.abs(value) > 1e10) {
    throw new Error(
      `${place}: ${value} is too large for seconds. If the file has milliseconds, untick "Times are in seconds".`,
    );
  }
  return unit === 'seconds' ? value * 1000 : value;
}

/** Throws an `Error` for people to read, with the line and the column of the first thing that is wrong. */
export function parseCsv(text: string, unit: Unit): Rows {
  if (text.length > LARGEST) {
    throw new Error(`This is too much text. The limit is ${LARGEST / 1e6} MB.`);
  }
  if (!text.trim()) {
    throw new Error('There are no rows.');
  }
  // Excel can begin a file with an invisible mark (BOM), ends each line with two characters, and leaves an empty line at the end.
  const lines = text
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split(/\r?\n/);
  const quoted = lines.findIndex((line) => line.includes('"'));
  if (quoted >= 0) {
    throw new Error(`Line ${quoted + 1}: there is a quote ("). Write the cells without quotes.`);
  }
  const columns = columnsOf(lines[0]!);
  if (lines.length === 1) {
    throw new Error('There is no row below the header.');
  }

  const lineOf = new Map<number, number>();
  let [previous, decimals] = [-Infinity, 0];
  const bars = lines.slice(1).map((text, i) => {
    const line = i + 2;
    if (!text.trim()) {
      throw new Error(`Line ${line} is empty.`);
    }
    const cells = text.split(',').map((cell) => cell.trim());
    if (cells.length !== columns.length) {
      throw new Error(`Line ${line}: it has ${cells.length} cells, and the header has ${columns.length}.`);
    }
    const place = (name: string) => `Line ${line}, column "${name}"`;
    const cellOf = (name: string) => cells[columns.indexOf(name)]!;
    const priceOf = (name: string) => {
      const price = numberOf(cellOf(name), place(name));
      decimals = Math.max(decimals, cellOf(name).split('.')[1]?.length ?? 0);
      return price;
    };

    const time = timeOf(cellOf('time'), place('time'), unit);
    const same = lineOf.get(time);
    if (same) {
      throw new Error(`${place('time')}: line ${same} has the same time, ${utc(time)}.`);
    }
    if (time < previous) {
      throw new Error(
        `${place('time')}: ${utc(time)} is before line ${line - 1}, ${utc(previous)}. The oldest row has to come first.`,
      );
    }
    lineOf.set(time, line);
    previous = time;

    const [open, high, low, close] = [priceOf('open'), priceOf('high'), priceOf('low'), priceOf('close')];
    if (high < low) {
      throw new Error(`${place('high')}: ${high} is below the low, ${low}.`);
    }
    for (const [name, price] of Object.entries({ open, close })) {
      if (price < low || price > high) {
        throw new Error(`${place(name)}: ${price} is not between the low, ${low}, and the high, ${high}.`);
      }
    }
    const bar: Bar = { time, open, high, low, close };
    if (!columns.includes('volume')) {
      return bar;
    }
    const volume = numberOf(cellOf('volume'), place('volume'));
    if (volume < 0) {
      throw new Error(`${place('volume')}: ${volume} is below 0.`);
    }
    return { ...bar, volume };
  });
  return { bars, decimals };
}

/** The text of a file. It is read in the browser and sent nowhere. */
export async function textOf(file: Blob): Promise<string> {
  if (file.size > LARGEST) {
    throw new Error(`The file has ${(file.size / 1e6).toFixed(1)} MB. The limit is ${LARGEST / 1e6} MB.`);
  }
  // `file.text()` would turn what it cannot read into other characters, without an error.
  const text = await file
    .arrayBuffer()
    .then((bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    .catch(() => '\0');
  if (text.includes('\0')) {
    throw new Error('This is not a text file in UTF-8. In a spreadsheet, save it as "CSV UTF-8".');
  }
  return text;
}
