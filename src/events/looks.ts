import type { ModuleChart } from '../module-types.ts';
import { reasonOf } from '../reason-of.ts';
import type { Options } from './options.ts';
import type { ChartEvent } from './types.ts';

const LETTERS = new Map([
  ['dividend', 'D'],
  ['earnings', 'E'],
  ['split', 'S'],
  ['news', 'N'],
]);

export interface Looks {
  label(kind: string): string;
  /** One letter. */
  mark(kind: string): string;
  /** Of the page. Undefined: ours. */
  color(event: ChartEvent): string | undefined;
  words(event: ChartEvent): string | undefined;
}

/** How the page wants each kind. What its functions throw is reported once, and then ours counts. `canPaint`: of a color that a function gave. */
export function createLooks(
  { text, reportError }: Pick<ModuleChart, 'text' | 'reportError'>,
  looks: () => Options['looks'],
  canPaint: (css: string) => boolean,
): Looks {
  const names = (kind: string) => {
    switch (kind) {
      case 'trade':
        return text('Trades');
      case 'dividend':
        return text('Dividends');
      case 'earnings':
        return text('Earnings');
      case 'split':
        return text('Splits');
      case 'news':
        return text('News');
      default:
        return kind;
    }
  };
  /** By the functions of the page, so that new ones are asked again. Each event is asked about once, and not in each frame. */
  const asked = new WeakMap<object, WeakMap<ChartEvent, string | undefined>>();
  const failed = new WeakSet<object>();
  const ask = (
    from: (event: never) => string,
    event: ChartEvent,
    name: string,
    isRight: (answer: unknown) => boolean,
  ) => {
    if (!asked.has(from)) {
      asked.set(from, new WeakMap());
    }
    const answers = asked.get(from)!;
    if (!answers.has(event)) {
      let answer: string | undefined;
      try {
        const given: unknown = (from as (event: ChartEvent) => unknown)(event);
        if (!isRight(given)) {
          throw new TypeError(`it gave ${reasonOf(given)}`);
        }
        answer = given as string;
      } catch (cause) {
        if (!failed.has(from)) {
          reportError(new Error(`"looks.${event.kind}.${name}" cannot be used: ${reasonOf(cause)}`, { cause }));
        }
        failed.add(from);
      }
      answers.set(event, answer);
    }
    return answers.get(event);
  };
  const label = (kind: string) => looks()[kind]?.label ?? names(kind);
  return {
    label,
    mark: (kind) => looks()[kind]?.mark ?? LETTERS.get(kind) ?? [...label(kind).trim()][0]!.toLocaleUpperCase(),
    color(event) {
      const color = looks()[event.kind]?.color;
      return typeof color === 'function'
        ? ask(color, event, 'color', (css) => typeof css === 'string' && canPaint(css))
        : color;
    },
    words(event) {
      const write = looks()[event.kind]?.text;
      return write && ask(write, event, 'text', (words) => typeof words === 'string' && words.trim() !== '');
    },
  };
}
