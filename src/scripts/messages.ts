/**
 * Goes up with every change that a file or a page of another age would not understand. The file keeps the older ones. 2: a run
 * without inputs, which also gives the definition. 3: how much of history a script needs, and texts and colors in its values.
 * 4: the source of a script, which the file compiles.
 */
export const MESSAGES = 4;
/** The formats of programs that this release knows. */
export const FORMATS: readonly number[] = [1];
/** Characters of a program: 200 kB of source, and what the compiler adds. */
export const MOST_CODE = 250_000;
/** Characters of what a script says about itself. */
export const MOST_DEFINITION = 100_000;

/** In English, to be translated by the page. What the browser says stands in `values` of '{problem}'. `line`: in the program, null if nobody knows it. */
export interface Problem {
  readonly text: string;
  readonly values?: Readonly<Record<string, string | number>> | undefined;
  readonly line: number | null;
  /** What `validate` of the script says: only other inputs solve it. */
  readonly ofInputs?: boolean | undefined;
  /** Only of a source that cannot be compiled. */
  readonly column?: number | undefined;
}

/** From the page to the iframe. `candlespan` is the number of the messages that this page speaks. */
export type ToFrame =
  /** With one port, which the Worker gets. A source is compiled first. */
  | ({ readonly candlespan: number; readonly is: 'start'; readonly worker: number } & (
      | { readonly source: string }
      | { readonly code: string }
    ))
  | { readonly candlespan: number; readonly is: 'end'; readonly worker: number };

export type FromFrame =
  /** It runs, and could start a Worker. */
  | { readonly is: 'hello'; readonly messages: readonly number[]; readonly formats: readonly number[] }
  /** It runs and must not or cannot be used. */
  | { readonly is: 'unusable'; readonly why: 'origin' | 'worker' }
  /** What was made of a source. Its Worker starts after that. */
  | { readonly is: 'compiled'; readonly worker: number; readonly code: string }
  /** The program does not start. null: the browser cannot read it and does not say why. */
  | { readonly is: 'unreadable'; readonly worker: number; readonly problem: Problem | null }
  | { readonly is: 'ended'; readonly worker: number };

/** From the page to the Worker, by the port. */
export interface RunOrder {
  readonly run: number;
  /** Symbol and interval. The Worker keeps their bars for the next run. */
  readonly series: string;
  /** It can forget these. */
  readonly gone: readonly string[];
  /** The Worker has the first `from` bars. The columns have those after them: time, open, high, low, close, volume. */
  readonly from: number;
  readonly columns: readonly Float64Array[];
  /** Whether the last bar is closed. All others are. */
  readonly closed: boolean;
  /** null: the defaults that the program names, and the answer has its definition. */
  readonly inputs: Readonly<Record<string, number | string | boolean>> | null;
  /** The answer has the definition too, so the page can compare it with the stored one. */
  readonly describe?: boolean | undefined;
  readonly market: {
    readonly symbol: string;
    readonly tickSize: number;
    readonly timezone: string;
    readonly interval: string;
  };
  /** Only the values from this bar on are wanted. */
  readonly known: number;
  /** Nothing is older than the first bar. Missing in messages before 3: it was always so. */
  readonly complete?: boolean;
  /** No older bars will come, because this page loads no more. */
  readonly last: boolean;
  /** Of an answer before, over the same first bar. null: it has to be measured. */
  readonly warmup: number | null;
}
/** One per bar: NaN for no number, null for no text and no color. */
export type List = Float64Array | (string | null)[];
/** As the chart takes them. The names of the colors only if a bar has one. */
export type PlotValues = List | { readonly values: List; readonly colors: (string | null)[] };

export type FromWorker =
  | { readonly is: 'ready' }
  /** Our part has not started the program. */
  | { readonly is: 'unsafe'; readonly why: string }
  /** From now on lines of the trader run, and the page counts, anew with each walk. */
  | { readonly is: 'begins'; readonly run: number }
  /** By plot, from bar `known` on. So many as `warmup` of the first bars are not certain. `definition`: as JSON, if the order wants it or had no inputs. */
  | {
      readonly is: 'values';
      readonly run: number;
      readonly values: Readonly<Record<string, PlotValues>>;
      readonly definition?: string | undefined;
      readonly warmup: number;
    }
  /** No values yet: so many bars are needed, or it is not known how many. */
  | { readonly is: 'more'; readonly run: number; readonly bars: number }
  /** `forGood`: so will every other run of the program end, whatever its bars and inputs are. */
  | { readonly is: 'problem'; readonly run: number; readonly problem: Problem; readonly forGood?: boolean };
