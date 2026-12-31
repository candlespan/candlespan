import { withChanges } from '../known-options.ts';
import { isObject } from '../tell-page.ts';
import { areNames, CROSSINGS, isText } from './read.ts';
import type { AlertOptions, AlertsHere, AlertSource, Crossing } from './types.ts';

export interface Options {
  readonly source: AlertSource | AlertsHere | null;
  readonly controls: boolean;
  readonly available: readonly Crossing[];
  readonly channels: Readonly<Record<string, string>>;
  readonly form: AlertOptions['form'];
  readonly plus: boolean;
  readonly onFire: AlertOptions['onFire'];
  readonly color: string | undefined;
}

const KNOWN = ['source', 'controls', 'available', 'channels', 'form', 'plus', 'onFire', 'color'] as const;

const wrong = (reason: string) => new TypeError(`alerts: ${reason}`);

function readSource(source: unknown): AlertSource | null {
  if (source === null) {
    return null;
  }
  const { getAlerts, save, watch } = (isObject(source) ? source : {}) as Partial<AlertSource>;
  if (typeof getAlerts !== 'function') {
    throw wrong('"source" must be an object with "getAlerts", or null');
  }
  if (save !== undefined && typeof save !== 'function') {
    throw wrong('"source.save" must be a function');
  }
  if (watch !== undefined && typeof watch !== 'function') {
    throw wrong('"source.watch" must be a function');
  }
  const { onlyHere, fire } = source as Partial<AlertsHere>;
  if (onlyHere && typeof fire !== 'function') {
    throw wrong('"source.onlyHere" is for localAlerts() only');
  }
  return source as AlertSource;
}

/** `current` with `changes`, where undefined is the default, and what follows from both. Throws for a wrong one. */
export function readOptions(current: AlertOptions, changes: AlertOptions): { given: AlertOptions; options: Options } {
  const given = withChanges<AlertOptions>('alerts', KNOWN, current, changes);
  const {
    source = null,
    controls = true,
    available = CROSSINGS,
    channels = {},
    form,
    plus = false,
    onFire,
    color,
  } = given;
  if (onFire !== undefined && typeof onFire !== 'function') {
    throw wrong('"onFire" must be a function');
  }
  for (const [name, value] of Object.entries({ controls, plus })) {
    if (typeof value !== 'boolean') {
      throw wrong(`"${name}" must be true or false`);
    }
  }
  if (!areNames(available) || !available.every((each) => CROSSINGS.includes(each))) {
    throw wrong(`"available" must be a list of ${CROSSINGS.map((each) => `'${each}'`).join(', ')}`);
  }
  if (!isObject(channels) || Array.isArray(channels) || !Object.entries(channels).flat().every(isText)) {
    throw wrong('"channels" must be an object with a text for each name');
  }
  if (form !== undefined && typeof form !== 'function') {
    throw wrong('"form" must be a function');
  }
  if (color !== undefined && typeof color !== 'string') {
    throw wrong('"color" must be a color');
  }
  return {
    given,
    options: {
      source: readSource(source),
      controls,
      available: Object.freeze([...available]),
      channels: Object.freeze({ ...channels }),
      form,
      plus,
      onFire,
      color,
    },
  };
}

/** Only with a page: a server has nothing that reads a color. */
export function checkColor({ color }: Options, canPaint: (css: string) => boolean): void {
  if (color !== undefined && !canPaint(color)) {
    throw wrong(`"color" is no color: "${color}"`);
  }
}
