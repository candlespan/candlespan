import { reasonAgainst, type Field } from './controls/inputs.ts';
import { reasonOf } from './reason-of.ts';
import { isObject } from './tell-page.ts';
import { translate } from './text.ts';

/**
 * The changes by name, each one read once, also those that an instance has from its class. Throws for what is no object,
 * and for a name that `table` does not have: a typo that does nothing is hard to find.
 */
export function changesOf(owner: string, table: object, changes: object): [key: string, value: unknown][] {
  if (!isObject(changes)) {
    throw new TypeError(`${owner}: the settings have to be an object`);
  }
  const unknown = Object.keys(changes).find((key) => !Object.hasOwn(table, key));
  if (unknown !== undefined) {
    throw new TypeError(`${owner}: unknown setting "${unknown}"`);
  }
  return Object.keys(table)
    .filter((key) => key in changes)
    .map((key) => [key, (changes as Record<string, unknown>)[key]]);
}

/** Why a value does not fit, in English for the developer, or null. */
export const flawOfValue = (field: Field, value: unknown) =>
  reasonAgainst(field, value, (text, values) => translate(undefined, text, values));

/** Throws for the developer: a RangeError for a value of the right type, else a TypeError. */
export function checkField(owner: string, key: string, field: Field, value: unknown): void {
  const reason = flawOfValue(field, value);
  if (reason === null) {
    return;
  }
  const Kind = typeof value === typeof field.default ? RangeError : TypeError;
  throw new Kind(`${owner}: "${key}" cannot be ${reasonOf(value)}: ${reason}`);
}
