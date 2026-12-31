import type { Layer, LegendRow } from '../module-types.ts';
import { isObject } from '../tell-page.ts';

/** What a type is drawn with. */
export interface TypeSettings {
  /** Undefined: `theme.text`. */
  readonly color: string | undefined;
  readonly lineWidth: number;
  /**
   * A price. Only for a type with `level`. Null: there is none for what the chart shows now. Draw without it, its row asks
   * for it.
   */
  readonly level: number | null;
}

/** A layer whose row in the legend is a plain function: the module with the types draws it. */
export interface TypeLayer extends Omit<Layer, 'legend'> {
  legend?(index: number): LegendRow | null;
}

export interface ChartTypeDefinition<Id extends string = string> {
  /** It is saved, so it must never change. Yours with a prefix: 'acme/dots'. */
  readonly id: Id;
  /** English, translated like `text`. */
  readonly name: string;
  /** Path data of an SVG, 24 by 24. Default: the first letter of the name. */
  readonly icon?: string | undefined;
  /** Its shapes stand at values that are no prices of their bar, as in Heikin-Ashi. The legend names it then. */
  readonly derived?: boolean | undefined;
  /** It needs a price from the trader, for example the entry. */
  readonly level?: boolean | undefined;
  /** Called when it is chosen, and again when a setting changes. Null: the candles of the chart. */
  readonly layer: ((settings: TypeSettings) => TypeLayer) | null;
}

/** Returns what is wrong with a type. Untyped code gets here too. */
function flawOf({ id, name, icon, layer }: ChartTypeDefinition): string | null {
  if (!id || typeof id !== 'string' || !name || typeof name !== 'string') {
    return 'needs an id and a name';
  }
  if (layer !== null && typeof layer !== 'function') {
    return 'needs a layer, which is a function or null';
  }
  // `chart.state.chartType` would say that candles are shown.
  if (id === 'candles' && layer) {
    return 'is the id of the candles of the chart';
  }
  if (icon !== undefined && (!icon || typeof icon !== 'string')) {
    return 'needs an icon as the path data of an SVG';
  }
  return null;
}

/** What came out of `defineChartType`. */
const made = new WeakSet<object>();

/** Checks the type, and freezes it. One that has been here before stays the same object. */
export function defineChartType<const Id extends string>(type: ChartTypeDefinition<Id>): ChartTypeDefinition<Id> {
  if (!isObject(type)) {
    throw new TypeError('defineChartType needs a type');
  }
  const flaw = flawOf(type);
  if (flaw) {
    throw new RangeError(`Chart type "${type.id}": ${flaw}`);
  }
  if (made.has(type)) {
    return type;
  }
  const { id, name, icon, derived, level, layer } = type;
  // By name and bound, because a spread leaves out what an instance has from its class.
  const own = Object.freeze({
    id,
    name,
    icon,
    derived: Boolean(derived),
    level: Boolean(level),
    layer: layer && layer.bind(type),
  });
  made.add(own);
  return own;
}
