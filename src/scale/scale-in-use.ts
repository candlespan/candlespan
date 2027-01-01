import type { Logarithm, RelativeLabels, ScaleSetting } from '../module-types.ts';
import type { Bar, Interval, Language, PriceLabels } from '../types.ts';
import type { Others } from './others.ts';
import { LOWEST, type PriceAxis } from './price-axis.ts';

/** The first and the last bar in view. */
export type Visible = { readonly from: number; readonly to: number };

/** What an axis writes that counts from a base. */
export interface RelativeTexts {
  /** At a tick, which is a price. */
  tick(price: number): string;
  /** In a tag, above the price. */
  tag(price: number): string;
}

export interface PickInput {
  readonly bars: readonly Bar[];
  readonly complete: boolean;
  readonly interval: Interval;
  readonly timezone: string; // of the exchange, never that of the time axis
  readonly fromSunday?: boolean; // see `weekFromSunday`
}

/** What has become of a picked day in a frame. The next frame gives it back. */
export interface Picked {
  /** The bar that it begins with, or why there is none. */
  readonly at: number | 'loading' | 'missed';
  readonly time: number; // of that bar, Infinity without one
}

export interface CountInput {
  readonly bars: readonly Bar[];
  readonly visible: Visible | null;
  /** Null: no day was picked. */
  readonly picked: Picked['at'] | null;
}

/** Since when it counts, and for whom. */
export interface Counted {
  /** What the axis writes. 'price' although something else is wanted, while there is nothing to count from. */
  readonly labels: PriceLabels;
  /**
   * The bar at whose close it begins. Not its index, which moves with every older page. A close at or below 0 is no base:
   * then `labels` is 'price', and the legend names this bar. Null: nobody wants to count, or its day is loading.
   */
  readonly base: { readonly time: number; readonly close: number } | null;
  /** What has become of a picked day, null if it is there or if nobody wants one. */
  readonly day: 'loading' | 'missed' | null;
  /** By the `key` of other symbols: a price of it times this is where it stands on the axis. One without has no line, no tag and no percentage now. */
  readonly factors: ReadonlyMap<object, number>;
}

export interface ScaleAbout {
  readonly interval: Interval;
  readonly timezone: string; // of the time axis
  readonly language: Language;
  readonly config: {
    readonly timeAxis: false | { readonly format?: ((time: number, kind: 'tick' | 'crosshair') => string) | undefined };
  };
  readonly chosen: Pick<ScaleSetting, 'since'>;
}

/** What `RelativeLabels` can do. It comes with the module that chooses it, and a chart in prices does not load it. */
export interface RelativeRules extends RelativeLabels {
  /** Once in every frame while a day is picked. `before` is the answer for the frame before, null if there was none. */
  pick(day: string, input: PickInput, before: Picked | null): Picked;
  count(input: CountInput): Counted;
  /** The first other symbol with a price in view that stands below `lowest` on the axis, null without one. */
  nearZero(visible: Visible, lowest: number, counted: Counted): string | null;
  /** The ticks, at least `spacing` pixels apart, and what is written. A tick is a price too, so everything else goes on in prices. */
  axis(
    axis: PriceAxis,
    base: number,
    spacing: number,
    language: Language,
  ): { readonly ticks: number[]; readonly relative: RelativeTexts };
  /** The same with other symbols in the main pane. */
  with(others: Others): RelativeRules;
  /** What a trader has to know, null for nothing. A screen reader hears it when `key` is another one. */
  note(counted: Counted, about: ScaleAbout): { readonly key: unknown; readonly label: string } | null;
}

/** What was chosen, as `setScale` has checked it. */
export interface ChosenScale extends ScaleSetting {
  readonly labels?: RelativeRules | undefined;
}

/** No module has chosen anything. */
export const LINEAR: ChosenScale = Object.freeze({});

export interface ScaleInUse extends Counted {
  readonly logarithm: Logarithm | null;
  /**
   * The symbol whose price at or below 0, or so close to it that it rounds to 0, keeps the chosen logarithm away. The price
   * of another symbol counts where it stands on the axis.
   */
  readonly linearFor: string | null;
  /** Who counts, null for prices. */
  readonly rules: RelativeRules | null;
}

/** Prices on a linear axis, as without any module. */
export const PRICES: ScaleInUse = {
  logarithm: null,
  linearFor: null,
  rules: null,
  labels: 'price',
  base: null,
  day: null,
  factors: /* @__PURE__ */ new Map(),
};

export interface ScaleInput extends CountInput {
  readonly chosen: ChosenScale;
  readonly symbolName: string;
  readonly tickSize: number;
  /** What a drag holds in the main pane, with the scale of the last frame. */
  readonly held: { readonly axis: PriceAxis; readonly before: ScaleInUse } | null;
}

/** Whose price has no place on a logarithm, or lies below every range of one: it must not be hidden. */
function nearZero({ symbolName, tickSize, bars, visible }: ScaleInput, scale: ScaleInUse): string | null {
  if (!visible) {
    return null;
  }
  const lowest = LOWEST * tickSize;
  for (let i = visible.from; i <= visible.to; i++) {
    if (bars[i]!.low < lowest) {
      return symbolName;
    }
  }
  return scale.rules && scale.rules.nearZero(visible, lowest, scale);
}

/** What the main axis shows, which can differ from what was chosen. The choice itself is never changed. */
export function scaleInUse(input: ScaleInput): ScaleInUse {
  const {
    chosen: { logarithm = null, labels },
    held,
  } = input;
  // The price under a finger must not move: neither a new price nor another choice counts before the release.
  if (held) {
    const { axis, before } = held;
    return { ...before, logarithm: axis.logarithm, linearFor: logarithm && !axis.logarithm ? before.linearFor : null };
  }
  const scale = labels ? { ...PRICES, rules: labels, ...labels.count(input) } : PRICES;
  if (!logarithm) {
    return scale;
  }
  const linearFor = nearZero(input, scale);
  return { ...scale, logarithm: linearFor === null ? logarithm : null, linearFor };
}
