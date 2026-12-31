import type { Problem, RunOrder } from '../scripts/messages.ts';
import { guard } from './guard.ts';
import { problemOf, RUN_TEXTS } from './problem.ts';
import { Rows, type Lists } from './row.ts';
import type { ScriptBar } from './script-bar.ts';

export type RunnableProgram = (exports: Record<string, unknown>, require: (name: string) => unknown) => void;
export interface StartOf {
  /** null: the defaults of the definition. */
  readonly inputs: RunOrder['inputs'];
  readonly market: RunOrder['market'];
  readonly describe?: boolean | undefined;
}
/** By plot, one value per bar. `definition` is there after a start without inputs, or one that asks for it. */
export type Walked =
  | {
      readonly values: Lists;
      readonly definition?: string | undefined;
      /** `history: 'all'`. */
      readonly all: boolean;
      /** One of them has no value anywhere, and is NaN and not null at the last bar: it would like to have one. */
      readonly waits: boolean;
    }
  | { readonly problem: Problem };

/** All that a run with inputs reads of a script. The page has checked its own copy of the rest. */
interface Definition {
  readonly inputs?: unknown;
  readonly plots: object;
  readonly history?: unknown;
  validate?(inputs: object): unknown;
  start(inputs: object, market: StartOf['market']): unknown;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const isDefinition = (value: unknown): value is Definition =>
  isObject(value) && isObject(value.plots) && typeof value.start === 'function';

/** What a script says about itself, as plain data. The page takes it for a text of the trader and checks all of it. */
function textOf(definition: object): string {
  const { name, description, inputs, pane, range, levels, decimals, plots, fills, history } = definition as Record<
    string,
    unknown
  >;
  return JSON.stringify({ name, description, inputs, pane, range, levels, decimals, plots, fills, history });
}

/** Without the colors, as the page gives them. */
function defaultsIn(definition: string): Record<string, unknown> {
  const { inputs } = JSON.parse(definition) as { inputs?: unknown };
  const named = Object.entries(isObject(inputs) ? inputs : {}).filter(
    ([, input]) => isObject(input) && input.type !== 'color',
  );
  return Object.fromEntries(named.map(([name, input]) => [name, (input as { default?: unknown }).default]));
}

/**
 * Runs a program once over the bars, the oldest first. `first`: the line of the whole text on which line 1 of the
 * program stands. Whatever the program can reach of ours is made for this run, but for the bars, which are frozen: it
 * must not find anything in the next one. The rule sees the bars from `from` on, before that there is no value. `rules` still notes what a promise breaks after this has returned.
 */
export function walk(
  program: RunnableProgram,
  bars: readonly ScriptBar[],
  start: StartOf,
  first: number,
  rules = guard(first),
  from = 0,
): Walked {
  try {
    const exports: Record<string, unknown> = {};
    const require = Object.freeze((name: string) =>
      name === '@candlespan/scripts/sdk' ? rules.library : rules.stop({ text: RUN_TEXTS.import }),
    );
    program(exports, require);
    const definition = exports.default;
    if (!isDefinition(definition)) {
      return rules.stop({ text: RUN_TEXTS.script });
    }
    const rows = new Rows(definition, bars.length);
    rules.knows(definition.history);
    const text = start.inputs && !start.describe ? undefined : textOf(definition);
    const inputs = Object.freeze({ ...(start.inputs ?? defaultsIn(text!)) });
    // Everything but a text is none, also the `true` of `fast < slow || 'Fast has to be below Slow'`.
    const reason = definition.validate?.(inputs);
    if (reason && typeof reason === 'string') {
      return { problem: { text: '{problem}', values: { problem: reason.slice(0, 200) }, line: null, ofInputs: true } };
    }
    const rule = definition.start(inputs, Object.freeze({ ...start.market }));
    if (typeof rule !== 'function') {
      return rules.stop({ text: RUN_TEXTS.rule });
    }
    rules.started();
    for (let i = from; i < bars.length; i++) {
      rows.take(rule(bars[i]), i);
      rules.barDone();
    }
    return {
      values: rows.lists,
      all: definition.history === 'all',
      waits: rows.waits,
      ...(text !== undefined && { definition: text }),
    };
  } catch (thrown) {
    return { problem: rules.broken() ?? problemOf(thrown, first) };
  }
}
