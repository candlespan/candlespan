import type { PlotValues, List } from '../scripts/messages.ts';

const MOST_PLOTS = 32;
/** Characters of a mark. The chart refuses a longer one. */
const MOST_LETTERS = 40;
/** Characters of the name of a plot. Each answer has all names, and the page stands still while it reads long ones. */
const MOST_NAME = 100;

/** By plot. Beside a plot can lie the names of its colors, under `colorsOf` of its name. */
export type Lists = Readonly<Record<string, List>>;

const colorsOf = (plot: string) => `${plot}\ncolors`;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

interface Plot {
  readonly name: string;
  readonly list: List;
  readonly isMark: boolean;
  colors: (string | null)[] | undefined;
  /** At the last bar it was a number that is none: it would like to have one. */
  waits: boolean;
}

/** Takes what a script gives for each bar apart. What does not fit is none, and what is written in a getter runs once. */
export class Rows {
  private readonly plots: Plot[];
  private readonly names: ReadonlySet<string>;
  // Not a parameter property: Node runs this file as it is, for examples/study-server.ts.
  private readonly count: number;

  constructor(definition: { readonly plots: object; readonly inputs?: unknown }, count: number) {
    this.count = count;
    this.names = new Set(
      Object.entries(Object(definition.inputs)).flatMap(([name, input]) =>
        Object(input).type === 'color' ? name : [],
      ),
    );
    this.plots = Object.entries(definition.plots)
      .filter(([name]) => name.length <= MOST_NAME)
      .slice(0, MOST_PLOTS)
      .map(([name, plot]) => {
        const isMark = Object(plot).type === 'mark';
        return {
          name,
          isMark,
          list: isMark ? Array<string | null>(count).fill(null) : new Float64Array(count).fill(NaN),
          colors: undefined,
          waits: false,
        };
      });
  }

  take(row: unknown, bar: number): void {
    for (const plot of this.plots) {
      const given = isObject(row) ? row[plot.name] : undefined;
      const value = isObject(given) ? given[plot.isMark ? 'text' : 'value'] : given;
      const color = isObject(given) ? given.color : undefined;
      plot.waits = typeof value === 'number' && !plot.isMark;
      if (plot.isMark ? typeof value !== 'string' || !value : !Number.isFinite(value)) {
        continue;
      }
      plot.list[bar] = plot.isMark ? (value as string).slice(0, MOST_LETTERS) : (value as number);
      if (!this.names.has(color as string)) {
        continue;
      }
      plot.colors ??= Array<string | null>(this.count).fill(null);
      plot.colors[bar] = color as string;
    }
  }

  get lists(): Lists {
    return Object.fromEntries(
      this.plots.flatMap(({ name, list, colors }) =>
        colors
          ? [
              [name, list],
              [colorsOf(name), colors],
            ]
          : [[name, list]],
      ),
    );
  }

  /** A plot has no value anywhere, and a number that is none at the last bar. */
  get waits(): boolean {
    return this.plots.some(({ waits, list }) => waits && (list as Float64Array).every(Number.isNaN));
  }
}

/** Copies from bar `from` on, as an answer has them. */
export function answerFrom(lists: Lists, from = 0): Readonly<Record<string, PlotValues>> {
  const plots = Object.keys(lists).filter((name) => !name.includes('\n'));
  return Object.fromEntries(
    plots.map((name) => {
      const values = lists[name]!.slice(from);
      const colors = lists[colorsOf(name)] as (string | null)[] | undefined;
      return [name, colors ? { values, colors: colors.slice(from) } : values];
    }),
  );
}
