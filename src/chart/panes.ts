import type { ChartType, Layer, Pane } from '../module-types.ts';
import { autoRange, LOWEST, placed, PriceAxis, type PriceRange } from '../scale/price-axis.ts';
import { formatValue, valueDecimals, valueStep } from '../scale/price-labels.ts';
import {
  scaleInUse,
  type ChosenScale,
  type Picked,
  type RelativeTexts,
  type ScaleInUse,
} from '../scale/scale-in-use.ts';
import type { Bar, Language } from '../types.ts';
import { priceMargin, type ChartConfig } from './config.ts';
import { priceFormat } from './price-format.ts';

export type Place = Parameters<Pane['addElement']>[1];

export interface PaneElement {
  readonly element: HTMLElement;
  readonly place: Place;
}

/** Fixed, or without a `max` from `min` to what the layers want. */
export interface PaneRange {
  readonly min: number;
  readonly max?: number | undefined;
}

/** What is shown in a pane. `range` and `format` count only for the panes below the main one. */
export interface PaneSource {
  readonly key?: object; // of a pane below the main one, the same one as long as it exists
  readonly layers: readonly Layer[];
  readonly type?: ChartType; // in the place of the candles, only in the main pane
  readonly elements?: readonly PaneElement[];
  readonly range?: PaneRange; // otherwise the axis follows the layers
  readonly format?: (value: number) => string;
}

/** All layers of a pane that are asked for a range, bars, history and a row. The one of the type first. */
export const layersOf = ({ type, layers }: PaneSource): readonly Layer[] => (type ? [type.layer, ...layers] : layers);

/** When the place `index` right of the last bar begins, if a layer can tell. */
export function futureOf(panes: readonly PaneSource[]): ((index: number) => number) | null {
  const layer = panes.flatMap(layersOf).find(({ future }) => future);
  return layer ? (index) => layer.future!(index) : null;
}

/** CSS pixels from the top of the chart. Without an axis there is nothing to scale by. */
export interface PaneLayout {
  top: number;
  height: number;
  axis: PriceAxis | null;
  ticks: number[]; // that have a label
  format(value: number): string;
  relative?: RelativeTexts | undefined; // what an axis writes that counts from a base
}

/** The scale of the pane with this layer stays as it is, whatever the bars and the layers want. */
export interface HeldScale {
  readonly layer: Layer | null; // null: the main pane, whatever its layers are
  readonly axis: PriceAxis;
}

export interface PanesInput {
  bars: readonly Bar[];
  panes: readonly PaneSource[]; // the main one first
  manualRange: PriceRange | null;
  held: HeldScale | null;
  chosen: ChosenScale; // for the main pane
  picked: Picked['at'] | null;
  symbolName: string;
  before: ScaleInUse; // of the last frame
  tickSize: number;
  language: Language;
  config: Pick<ChartConfig, 'priceAxis' | 'panes'>;
  legendRoom?: number; // share of the main pane that the prices leave free for its legend
}

type Visible = { from: number; to: number };

/** Pixels between two prices at least. */
const PRICE_SPACING = 40;
/** Pixels between the ticks of an extra pane, about the height of a label. Such a pane is too low for more. */
const TICK_SPACING = 18;
/** Far beyond every real value, and arithmetic with it stays finite. */
const MAX_VALUE = 1e100;

/** Main pane first. The shares are of `total`: each of the others gets `height`, but all together at most `maxHeight`. */
export function paneHeights(total: number, extra: number, { height, maxHeight }: ChartConfig['panes']): number[] {
  const each = Math.floor(Math.min(total * height, (total * maxHeight) / Math.max(1, extra)));
  return [total - extra * each, ...Array<number>(extra).fill(each)];
}

function usable({ min, max }: PriceRange): boolean {
  return [min, max].every((value) => Number.isFinite(value) && Math.abs(value) < MAX_VALUE) && min <= max;
}

/** Whether a pane can have this as its range. */
export function isAxis({ min, max = MAX_VALUE / 2 }: PaneRange): boolean {
  return usable({ min, max }) && min < max;
}

/**
 * What the layers want to fit on the axis. A module can return anything, and what is no range does not count. An end below
 * `lowest`, which is as far down as a logarithm goes, does not count either. `min` is Infinity if that is so for all of them.
 */
function layerRange(layers: readonly Layer[], { from, to }: Visible, lowest = -Infinity): PriceRange | null {
  let min = Infinity;
  let max = -Infinity;
  for (const layer of layers) {
    const range = layer.range?.(from, to);
    if (!range || !usable(range) || range.max < lowest) {
      continue;
    }
    if (range.min >= lowest) {
      min = Math.min(min, range.min);
    }
    max = Math.max(max, range.max);
  }
  return max > -Infinity ? { min, max } : null;
}

/** The pane can have another height than at the start of the drag. */
const heldAxis = (held: HeldScale | null, { layers }: PaneSource, height: number, isMain = false) =>
  held && (held.layer ? layers.includes(held.layer) : isMain) ? held.axis.with({ height }) : null;

/** A flat line gets an axis too. `smallest` is the smallest difference that a label shows, 0 if unknown. */
function withMargin({ min, max }: PriceRange, smallest: number): PriceRange {
  const size = Math.max(Math.abs(min), Math.abs(max));
  const flat = max - min <= Math.max(smallest / 2, size * 1e-12);
  const margin = flat ? Math.max(10 * smallest, size * 0.1) || 1 : (max - min) * 0.1;
  return { min: min - margin, max: max + margin };
}

function layoutExtra(
  source: PaneSource,
  top: number,
  height: number,
  visible: Visible | null,
  { held, tickSize, language: { locale } }: PanesInput,
): PaneLayout {
  const format = (value: number) => (source.format ? source.format(value) : formatValue(value, tickSize, locale));
  const smallest = source.format ? 0 : 10 ** -valueDecimals(tickSize);
  const automatic = () => {
    const wanted = visible && layerRange(source.layers, visible);
    if (!wanted || !given) {
      return wanted && withMargin(wanted, smallest);
    }
    const { min } = given;
    return { min, max: withMargin({ min, max: Math.max(min, wanted.max) }, smallest).max };
  };
  const given = source.range && isAxis(source.range) ? source.range : null;
  const own = () => {
    const range = given?.max === undefined ? automatic() : { min: given.min, max: given.max };
    return range && new PriceAxis(range, height);
  };
  const axis = visible && (heldAxis(held, source, height) ?? own());
  const ticks = axis ? labelledTicks(axis, valueStep(axis.range, smallest), TICK_SPACING, format) : [];
  return { top, height, axis, ticks, format };
}

/**
 * A format that rounds would put the same label at several heights, and at most of them it would be wrong. Then the
 * ticks are further apart, at rounder values, until each has a label of its own. The next value beyond each end counts
 * too: two that are in view can round to different labels by chance.
 */
function labelledTicks(axis: PriceAxis, unit: number, spacing: number, format: (value: number) => string): number[] {
  const ticks = axis.ticks(unit, spacing);
  const labels = ticks.map((tick) => format(tick));
  // An empty label names no wrong value, and its tick still has a grid line.
  const own = ticks.filter((_, i) => !labels[i] || labels[i] !== labels[i - 1]);
  // Not one on the other side of 0: a format may not know such a price and throw, and that would take the chart away.
  const beyond = (end = 0, next = 0) => ((2 * end - next) * end > 0 ? format(2 * end - next) : '');
  const row = ticks.length > 1 ? [beyond(ticks[0], ticks[1]), ...labels, beyond(ticks.at(-1), ticks.at(-2))] : labels;
  // A logarithm of a module can ignore the spacing, and then this would never end.
  if (spacing > 2 * axis.height || !row.some((label, i) => label && label === row[i - 1])) {
    return own;
  }
  const fewer = labelledTicks(axis, unit, 2 * spacing, format);
  return fewer.length ? fewer : own.slice(0, 1);
}

/** `auto` is the range that the pane has when it is not scaled by hand. */
interface MainScale {
  scale: ScaleInUse;
  auto: PriceRange | null;
  axis: PriceAxis | null;
  ticks: number[];
  relative?: RelativeTexts | undefined;
}

function mainScale(
  input: PanesInput,
  height: number,
  visible: Visible | null,
  format: PaneLayout['format'],
): MainScale {
  const { bars, chosen, picked, symbolName, before, manualRange, tickSize, language, config, legendRoom } = input;
  const main = input.panes[0]!;
  const held = heldAxis(input.held, main, height, true);
  const inUse = scaleInUse({
    chosen,
    symbolName,
    tickSize,
    bars,
    visible,
    picked,
    held: held && { axis: held, before },
  });
  if (!visible) {
    return { scale: inUse, auto: null, axis: null, ticks: [] };
  }
  const on = (scale: ScaleInUse): MainScale | null => {
    const { logarithm, rules, base } = scale;
    const { from, to } = visible;
    // A price that arrives during a drag can have no place on a logarithm.
    const wanted = () => layerRange(layersOf(main), visible, logarithm ? LOWEST * tickSize : undefined);
    const auto =
      held && logarithm
        ? held.range
        : autoRange(bars, from, to, tickSize, priceMargin(config), wanted(), logarithm, legendRoom);
    const range = held?.range ?? (manualRange && placed(manualRange, logarithm, tickSize)) ?? auto;
    const axis = new PriceAxis(range, height, logarithm);
    const works = () => placed(auto, logarithm, tickSize) !== null;
    const inPrices = () => ({ ticks: labelledTicks(axis, tickSize, PRICE_SPACING, format) });
    const own = !works()
      ? { ticks: [] }
      : rules && base && scale.labels !== 'price'
        ? rules.axis(axis, base.close, PRICE_SPACING, language)
        : inPrices();
    // Once more: it can be the ticks that fail.
    return works() ? { scale, auto, axis, ...own } : null;
  };
  // A logarithm is code of a module, and a broken one must not take the prices away.
  return on(inUse) ?? on({ ...inUse, logarithm: null, linearFor: null })!;
}

export function layoutPanes(
  input: PanesInput,
  height: number,
  visible: Visible | null,
): Pick<MainScale, 'scale' | 'auto'> & { panes: PaneLayout[] } {
  const {
    tickSize,
    language: { locale },
    config,
  } = input;
  const extra = input.panes.slice(1);
  const [mainHeight, ...heights] = paneHeights(height, extra.length, config.panes) as [number, ...number[]];
  const format = priceFormat(config, tickSize, locale);
  const { scale, auto, axis, ticks, relative } = mainScale(input, mainHeight, visible, format);
  const panes: PaneLayout[] = [{ top: 0, height: mainHeight, axis, ticks, format, relative }];
  let top = mainHeight;
  for (const [i, source] of extra.entries()) {
    panes.push(layoutExtra(source, top, heights[i]!, visible, input));
    top += heights[i]!;
  }
  return { scale, auto, panes };
}
