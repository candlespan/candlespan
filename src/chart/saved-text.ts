import type { Saved } from '../host/kept-settings.ts';
import { plain } from '../json.ts';
import { because, isObject } from '../tell-page.ts';
import { ChartError } from '../types.ts';

const isPlain = (value: unknown): value is Readonly<Record<string, unknown>> =>
  isObject(value) && !Array.isArray(value);

/** So much of a text is enough to find it. */
const MAX_TEXT = 40;

function kindOf(value: unknown): string {
  if (Array.isArray(value)) {
    return 'a list';
  }
  if (typeof value !== 'string') {
    return String(value);
  }
  return `the text ${JSON.stringify(value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value)}`;
}

/**
 * What a page has given as `saved`. A copy, frozen all the way down, so nobody can change it behind the chart. Never throws.
 * Whatever is no object is reported and stays in it: `KeptSettings` counts it as empty.
 */
export function readSaved(saved: unknown, report: (error: ChartError) => void): Saved {
  // Null is what JSON makes of an empty localStorage.
  if (saved === undefined || saved === null) {
    return Object.freeze({});
  }
  let text: unknown;
  try {
    text = plain(saved);
  } catch (cause) {
    report(new ChartError('invalid-data', because('"saved" is not used', cause).message, { cause }));
    return Object.freeze({});
  }
  const fits = (name: string, value: unknown) => {
    if (isPlain(value)) {
      return true;
    }
    report(new ChartError('invalid-data', `"${name}" is not used: it has to be an object, got ${kindOf(value)}`));
    return false;
  };
  if (!fits('saved', text)) {
    return Object.freeze({});
  }
  for (const [home, modules] of Object.entries(text as object)) {
    if ((home !== 'layout' && home !== 'person') || !fits(`saved.${home}`, modules)) {
      continue;
    }
    for (const [module, values] of Object.entries(modules as object)) {
      fits(`saved.${home}.${module}`, values);
    }
  }
  return text as Saved;
}
