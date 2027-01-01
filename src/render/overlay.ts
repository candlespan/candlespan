import type { Frame } from '../module-types.ts';
import { drawnY } from '../scale/drawn-y.ts';
import type { PriceAxis } from '../scale/price-axis.ts';
import { toTick } from '../scale/price-labels.ts';
import type { RelativeTexts } from '../scale/scale-in-use.ts';
import { formatTime, pageTime, type TimeTick } from '../scale/time-labels.ts';
import { xOfIndex, type View } from '../scale/view.ts';
import type { Bar, Interval, Theme } from '../types.ts';
import {
  HALF_DIGIT,
  LABEL_SPACING,
  placeAxisLabels,
  TAG_HEIGHT,
  TAG_LINE,
  tagHeight,
  tagMiddle,
  type AxisLabel,
} from './axis-labels.ts';
import type { PlacedText } from './pane-painter.ts';
import { STALE_CSS, STALE_TEXT_CSS } from './theme.ts';

/** In front of a time that no bar has yet. */
export const GUESS = '≈ ';
/** Between the edge of the axis and a label. */
export const PADDING = 6;
const TAG_RADIUS = 6;
/** Between a tag and the edge of the chart. */
const TAG_GAP = 3;

export interface OverlayPane {
  top: number;
  height: number;
  axis: PriceAxis | null;
  ticks: readonly number[];
  format(value: number): string;
  relative?: RelativeTexts | undefined; // missing: both are written by `format`
}

/** All lengths are CSS pixels; the panes together are `width` by `height`, the axes are right of and below them. */
export interface OverlayInput {
  dpr: number;
  width: number;
  height: number;
  theme: Theme;
  tagColor: string; // of the last price, opaque: a number of an axis can be under a tag
  tickColor: string; // of the numbers and times on the axes
  popover: string; // behind the labels of modules and of the crosshair, opaque too
  view: View;
  bars: readonly Bar[];
  panes: readonly OverlayPane[]; // the main one with the prices first
  frames: readonly Frame[]; // one per pane
  labels: readonly AxisLabel[]; // of modules, a later one lies above
  texts: readonly PlacedText[]; // of modules in the panes, a later one lies above
  timeTicks: readonly TimeTick[];
  tickSize: number;
  interval: Interval;
  timezone: string;
  locale: string | undefined;
  stale: boolean;
  // With the bar at that point, or the time of a place right of the last one. Null outside the panes.
  crosshair: { x: number; y: number; index: number; future?: number | undefined } | null;
  covered: number; // from the top: what a text of the legend may hide there has no label
  config: OverlayConfig;
}

/** Which parts there are. What is off is `false`. */
export interface OverlayConfig {
  readonly crosshair: false | { readonly vertical: boolean; readonly horizontal: boolean; readonly labels: boolean };
  readonly lastPrice: false | { readonly label: boolean; readonly color: 'text' | 'direction' };
  readonly priceAxis: false | object;
  readonly timeAxis: false | { readonly format?: ((time: number, kind: 'tick' | 'crosshair') => string) | undefined };
}

export const axisFont = (theme: Theme, weight = ''): string => `${weight} 12px ${theme.fontFamily}`;

/** A percentage never stands alone, so a pane that is too low for both has the price. */
const linesOf = ({ relative, height }: OverlayPane) => (relative && height >= tagHeight(2) ? 2 : 1);

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function drawText(context: CanvasRenderingContext2D, { area, x, y, text, look }: PlacedText, theme: Theme): void {
  const { color, size = 12, align = 'left', background } = look;
  context.save();
  context.beginPath();
  context.rect(0, area.top, area.width, area.height);
  context.clip();
  context.font = `${size}px ${theme.fontFamily}`;
  context.textBaseline = 'middle';
  const { width } = context.measureText(text);
  const left = x - (align === 'left' ? 0 : align === 'center' ? width / 2 : width);
  const middle = area.top + y;
  if (background !== undefined) {
    context.globalAlpha = 0.8;
    context.fillStyle = background;
    context.fillRect(left - 2, middle - size * 0.65, width + 4, size * 1.3);
    context.globalAlpha = 1;
  }
  context.fillStyle = color;
  context.fillText(text, left, middle);
  context.restore();
}

export function drawOverlay(context: CanvasRenderingContext2D, input: OverlayInput): void {
  const { dpr, width, height, theme, tagColor, view, bars, panes, tickSize, crosshair } = input;
  const { priceAxis, timeAxis, lastPrice, crosshair: cross } = input.config;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  const main = panes[0];
  if (!main?.axis) {
    return;
  }
  const right = context.canvas.width / dpr;
  for (const text of input.texts) {
    drawText(context, text, theme);
  }
  context.font = axisFont(theme);
  context.textBaseline = 'middle';
  context.textAlign = 'left';

  context.fillStyle = theme.grid;
  for (const pane of panes.slice(1)) {
    if (pane.height) {
      context.fillRect(0, pane.top, right, 1);
    }
  }

  // Half of a number can be read as another one. The upper line of a tag is the first that is covered.
  const isCovered = (middle: number, lines = 1) => middle - ((lines - 1) * TAG_LINE) / 2 - HALF_DIGIT < input.covered;

  const plate = (from: number, middle: number, wide: number, color: string, border: string | undefined, lines = 1) => {
    // The width of a text is not whole everywhere, and a border between two pixels is a blurred one.
    const left = Math.round(from * dpr) / dpr;
    const width = Math.round((from + wide) * dpr) / dpr - left;
    const height = tagHeight(lines);
    const top = middle - height / 2;
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(left, top, width, height, TAG_RADIUS);
    context.fill();
    if (border === undefined) {
      return;
    }
    context.strokeStyle = border;
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(left + 0.5, top + 0.5, width - 1, height - 1, TAG_RADIUS - 0.5);
    context.stroke();
  };

  const box = (middle: number, labels: readonly string[], color: string, text: string, border?: string) => {
    const labelWidth = Math.max(...labels.map((label) => context.measureText(label).width));
    // A number that loses digits is a wrong one, so a label that is wider than the axis covers some of the plot.
    const wanted = width + PADDING + labelWidth + TAG_GAP > right ? right - TAG_GAP - labelWidth - 2 * PADDING : width;
    // One that is wider than the chart is only a mark on the axis.
    const fits = wanted + PADDING >= 0;
    const left = fits ? wanted : width;
    plate(left, middle, right - TAG_GAP - left, color, border, labels.length);
    context.fillStyle = text;
    const first = middle - ((labels.length - 1) * TAG_LINE) / 2;
    if (fits) {
      for (const [i, label] of labels.entries()) {
        context.fillText(label, left + PADDING, first + i * TAG_LINE);
      }
    }
  };

  /** `y` is a place in the pane, and the tag stays inside it. */
  const tag = (pane: OverlayPane, y: number, value: number, color: string, text: string, border?: string) => {
    const lines = linesOf(pane);
    const labels = lines > 1 ? [pane.relative!.tag(value), pane.format(value)] : [pane.format(value)];
    const middle = pane.top + tagMiddle(y, pane.height, tagHeight(lines));
    if (!isCovered(middle, lines)) {
      box(middle, labels, color, text, border);
    }
  };

  const last = bars.at(-1)!;
  const lastY = drawnY(main.axis, last.close);
  const lastLines = linesOf(main);
  const lastHeight = tagHeight(lastLines);
  const lastTag = lastPrice && lastPrice.label ? tagMiddle(lastY, main.height, lastHeight) : null;

  for (const [i, pane] of (priceAxis ? panes : []).entries()) {
    const own = input.labels.filter((label) => label.pane === i);
    const tagHere = pane === main ? lastTag : null;
    // A tag that is not there because of the legend takes no text away.
    const isShown = tagHere !== null && !isCovered(tagHere, lastLines);
    const area = isShown ? { top: tagHere - lastHeight / 2, bottom: tagHere + lastHeight / 2 } : null;
    const labels = placeAxisLabels(own, input.frames[i]!, area, input.covered - pane.top);
    context.fillStyle = input.tickColor;
    for (const value of pane.ticks) {
      const y = pane.axis!.y(value);
      // A label cut by the edge or half hidden by another one is worse than none.
      if (y < TAG_HEIGHT / 2 || y > pane.height - TAG_HEIGHT / 2) {
        continue;
      }
      if (labels.some((label) => Math.abs(y - label.y) < LABEL_SPACING)) {
        continue;
      }
      if (tagHere !== null && Math.abs(y - tagHere) < lastHeight / 2 + HALF_DIGIT) {
        continue;
      }
      if (isCovered(pane.top + y)) {
        continue;
      }
      context.fillText((pane.relative?.tick ?? pane.format)(value), width + PADDING, pane.top + y);
    }
    for (const { label, y, legible } of labels) {
      // On whole pixels of the screen, or the border would be blurred.
      const middle = Math.round((pane.top + y - TAG_HEIGHT / 2) * dpr) / dpr + TAG_HEIGHT / 2;
      box(middle, [legible ? label.text : ''], input.popover, theme.text, label.color);
    }
  }
  context.fillStyle = input.tickColor;
  const timeY = height + 14;
  context.textAlign = 'center';
  for (const { index, label } of timeAxis && !isCovered(timeY) ? input.timeTicks : []) {
    const x = xOfIndex(view, width, bars.length, index);
    const half = context.measureText(label).width / 2;
    if (x >= half && x <= width - half) {
      context.fillText(label, x, timeY);
    }
  }
  context.textAlign = 'left';

  if (priceAxis && lastPrice && lastPrice.label) {
    context.font = axisFont(theme, '600');
    const direction = last.close >= last.open ? theme.up : theme.down;
    if (input.stale) {
      tag(main, lastY, last.close, STALE_CSS, STALE_TEXT_CSS);
    } else {
      tag(main, lastY, last.close, lastPrice.color === 'text' ? tagColor : direction, theme.background);
    }
    context.font = axisFont(theme);
  }

  if (!crosshair || !cross) {
    return;
  }
  const { index, future } = crosshair;
  const x = xOfIndex(view, width, bars.length, index);
  const pane = panes.find(({ top, height }) => crosshair.y >= top && crosshair.y < top + height);
  context.strokeStyle = theme.crosshair;
  context.lineWidth = 1;
  context.setLineDash([4, 4]);
  context.beginPath();
  if (cross.vertical) {
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }
  if (cross.horizontal && pane?.axis) {
    context.moveTo(0, crosshair.y);
    context.lineTo(width, crosshair.y);
  }
  context.stroke();
  context.setLineDash([]);

  if (!cross.labels) {
    return;
  }
  if (priceAxis && pane?.axis) {
    const y = crosshair.y - pane.top;
    const value = pane.axis.value(y);
    // A logarithm that has just failed gives none.
    if (!Number.isNaN(value)) {
      tag(pane, y, pane === main ? toTick(value, tickSize) : value, input.popover, theme.text, theme.crosshair);
    }
  }
  if (!timeAxis || isCovered(timeY)) {
    return;
  }
  const at = future ?? bars[index]!.time;
  const time =
    (future === undefined ? '' : GUESS) +
    pageTime(timeAxis, at, () => formatTime(at, input.interval, input.timezone, input.locale, 'needed'));
  const tagWidth = context.measureText(time).width + 2 * PADDING;
  const left = clamp(x - tagWidth / 2, 0, width - tagWidth);
  plate(left, timeY, tagWidth, input.popover, theme.crosshair);
  context.fillStyle = theme.text;
  context.fillText(time, left + PADDING, timeY);
}
