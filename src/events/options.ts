import { canPaint } from '../controls/contrast.ts';
import { withChanges } from '../known-options.ts';
import { reasonOf } from '../reason-of.ts';
import { isObject } from '../tell-page.ts';
import { readEvents } from './read.ts';
import type { ChartEvent, EventLook, EventOptions, EventSettings, EventSource } from './types.ts';

const STANDARD: readonly string[] = ['trade', 'dividend', 'earnings', 'split', 'news'];

/** Of any kind. */
export interface Look extends Pick<EventLook<never>, 'label' | 'mark'> {
  readonly color?: string | ((event: never) => string) | undefined;
  readonly text?: ((event: never) => string) | undefined;
}

/** Inside of the module a kind is a text. One of the page is read as news, which has the same fields. */
export interface AnyOptions
  extends Pick<EventOptions, 'source' | 'controls' | 'onPress' | 'popup'>, Partial<EventSettings<string>> {
  readonly available?: readonly string[] | undefined;
  readonly looks?: Readonly<Record<string, Look | undefined>> | undefined;
}

export interface Options extends Pick<AnyOptions, 'onPress' | 'popup'> {
  readonly available: readonly string[];
  readonly source: readonly ChartEvent[] | EventSource;
  readonly controls: boolean;
  readonly hidden: readonly string[];
  readonly looks: Readonly<Record<string, Look | undefined>>;
}

const KNOWN = ['available', 'source', 'controls', 'hidden', 'looks', 'onPress', 'popup'] as const;

const wrong = (reason: string) => new TypeError(`events: ${reason}`);

/** Different names. For what is stored too. */
export function readNames(value: unknown, name: string): readonly string[] {
  if (!Array.isArray(value) || value.some((each) => typeof each !== 'string' || !each.trim())) {
    throw wrong(`"${name}" must be a list of kinds`);
  }
  if (new Set(value).size !== value.length) {
    throw wrong(`"${name}" has a kind twice`);
  }
  return Object.freeze([...(value as string[])]);
}

function readLooks(looks: unknown): Options['looks'] {
  if (!isObject(looks)) {
    throw wrong('"looks" must be an object');
  }
  return Object.fromEntries(
    Object.entries(looks).map(([kind, look]: [string, unknown]) => {
      if (look === undefined) {
        return [kind, undefined];
      }
      if (!isObject(look)) {
        throw wrong(`"looks.${kind}" must be an object`);
      }
      const { label, mark, color, text, ...others } = look as Look;
      const [unknown] = Object.keys(others);
      if (unknown !== undefined) {
        throw wrong(`"looks.${kind}" has no "${unknown}"`);
      }
      if (label !== undefined && (typeof label !== 'string' || !label.trim())) {
        throw wrong(`"looks.${kind}.label" must be a text`);
      }
      if (mark !== undefined && (typeof mark !== 'string' || !mark.trim() || [...mark].length !== 1)) {
        throw wrong(`"looks.${kind}.mark" must be one letter`);
      }
      if (color !== undefined && typeof color !== 'string' && typeof color !== 'function') {
        throw wrong(`"looks.${kind}.color" must be a color or a function`);
      }
      if (text !== undefined && typeof text !== 'function') {
        throw wrong(`"looks.${kind}.text" must be a function`);
      }
      return [kind, { label, mark, color, text }];
    }),
  );
}

/** `current` with `changes`, where undefined is the default, and what follows from both. Throws for a wrong one. */
export function readOptions(
  current: Partial<AnyOptions>,
  changes: Partial<AnyOptions>,
  usual: readonly string[] = STANDARD,
): { given: Partial<AnyOptions>; options: Options } {
  const given = withChanges<AnyOptions>('events', KNOWN, current, changes);
  const { available = usual, source = [], controls = true, hidden = [], looks = {}, onPress, popup } = given;
  if (typeof controls !== 'boolean') {
    throw wrong('"controls" must be true or false');
  }
  for (const [name, value] of Object.entries({ onPress, popup })) {
    if (value !== undefined && typeof value !== 'function') {
      throw wrong(`"${name}" must be a function`);
    }
  }
  let events: Options['source'];
  if (isObject(source) && !Array.isArray(source)) {
    const { getEvents, watch } = source as Partial<EventSource>;
    if (typeof getEvents !== 'function') {
      throw wrong('"source" must be a list of events, or an object with "getEvents"');
    }
    if (watch !== undefined && typeof watch !== 'function') {
      throw wrong('"source.watch" must be a function');
    }
    events = source as EventSource;
  } else {
    try {
      events = readEvents(source, {}, '"source"');
    } catch (cause) {
      throw wrong(reasonOf(cause));
    }
  }
  const names = { available: readNames(available, 'available'), hidden: readNames(hidden, 'hidden') };
  // The copy, so that a list that the page changes in place is not another one with the next `update`.
  return {
    given: { ...given, source: events },
    options: { ...names, source: events, controls, looks: readLooks(looks), onPress, popup },
  };
}

/** Only with a page: a server has nothing that reads a color. */
export function checkColors({ looks }: Pick<Options, 'looks'>): void {
  for (const [kind, look] of Object.entries(looks)) {
    if (typeof look?.color === 'string' && !canPaint(look.color)) {
      throw wrong(`"looks.${kind}.color" is no color: "${look.color}"`);
    }
  }
}
