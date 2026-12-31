import { isObject } from '../tell-page.ts';
import type { ChartError } from '../types.ts';
import { LEAST } from './history.ts';
import { texts } from './texts.ts';
import type { InTheBrowser, ReadStorage, ScriptError, ScriptId, ScriptsOptions, Writing } from './types.ts';

/** The options with their defaults, and copies of what the page could change later. */
export interface Settings {
  readonly sandbox: string;
  readonly storage: ReadStorage;
  /** null: nobody can write a script. */
  readonly writing: Writing | null;
  readonly crashNote: InTheBrowser['crashNote'];
  readonly blocked: readonly ScriptId[] | 'all';
  /** Milliseconds for one run. */
  readonly run: number;
  readonly lag: number;
  readonly bars: number;
  readonly runs: 'close' | 'price';
  readonly title: string;
  readonly onScriptError: ((error: ScriptError) => void) | undefined;
  readonly onError: (error: ChartError) => void;
}

const shown = (value: unknown) =>
  typeof value === 'string' ? `"${value}"` : isObject(value) ? 'an object' : String(value);

function need(fits: boolean, name: string, what: string, value: unknown): void {
  if (!fits) {
    throw new RangeError(`scripts: "${name}" has to ${what}, not ${shown(value)}`);
  }
}

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isFunction = (value: unknown) => typeof value === 'function';
const isOptional = (value: unknown) => value === undefined || isFunction(value);

/** Throws a RangeError for a wrong option, with its name. */
export function checkedOptions(options: unknown): Settings {
  need(isObject(options), 'options', 'be an object', options);
  const given = options as { readonly [Name in keyof ScriptsOptions]: unknown };
  const { sandbox, storage, unsent, crashNote, blocked = [], limits = {}, runs = 'price', title = texts.mine } = given;
  const { onScriptError, onError = console.error } = given;

  need(
    isText(sandbox) && URL.canParse(sandbox, 'https://page.invalid'),
    'sandbox',
    'be the address of sandbox.html',
    sandbox,
  );
  const { load, watch, save, waiting } = Object(storage) as Record<string, unknown>;
  need(isFunction(load), 'storage.load', 'be a function', load);
  need(isOptional(watch), 'storage.watch', 'be a function', watch);
  need(isOptional(waiting), 'storage.waiting', 'be a function', waiting);
  const canReadAndWrite = (value: unknown) => {
    const { read, write } = Object(value) as Record<string, unknown>;
    return isFunction(read) && isFunction(write);
  };
  if (unsent !== undefined) {
    need(isFunction(save), 'storage.save', 'be a function', save);
    need(unsent === null || canReadAndWrite(unsent), 'unsent', 'be null or have the functions read and write', unsent);
  }
  if (crashNote !== undefined) {
    need(canReadAndWrite(crashNote), 'crashNote', 'have the functions read and write', crashNote);
  }
  const isId = (id: unknown) => typeof id === 'string' && id.startsWith('script:');
  need(
    blocked === 'all' || (Array.isArray(blocked) && blocked.every(isId)),
    'blocked',
    'be "all" or a list of ids that begin with "script:"',
    blocked,
  );
  need(isObject(limits), 'limits', 'be an object', limits);
  const { run = 1000, lag = 1000, bars = 50_000 } = limits as Record<string, unknown>;
  const isIn = (value: unknown, from: number, to: number) => typeof value === 'number' && value >= from && value <= to;
  need(isIn(run, 50, 10_000), 'limits.run', 'be a number from 50 to 10000', run);
  need(isIn(lag, 0, 1000), 'limits.lag', 'be a number from 0 to 1000', lag);
  need(
    Number.isInteger(bars) && isIn(bars, LEAST, 50_000),
    'limits.bars',
    `be a whole number from ${LEAST} to 50000`,
    bars,
  );
  need(runs === 'close' || runs === 'price', 'runs', 'be "close" or "price"', runs);
  need(isText(title), 'title', 'be a text', title);
  need(isOptional(onScriptError), 'onScriptError', 'be a function', onScriptError);
  need(isFunction(onError), 'onError', 'be a function', onError);

  return {
    writing: unsent === undefined ? null : { storage, unsent },
    sandbox,
    storage,
    crashNote,
    run,
    lag,
    bars,
    runs,
    title,
    onScriptError,
    onError,
    blocked: Array.isArray(blocked) ? [...(blocked as ScriptId[])] : 'all',
  } as Settings;
}
