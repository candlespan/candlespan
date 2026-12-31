import type { OpenedChart } from './setup.ts';

// A number about something else than it says would mislead, so each of these throws.

/** By how much a count of bars may differ: where the view ends depends on the number of frames that were drawn. */
const TOLERANCE = 0.05;

function visibleBars({ picture }: Pick<OpenedChart, 'picture'>): number {
  const visible = picture.layout?.visible;
  return visible ? visible.to - visible.from + 1 : 0;
}

export function checkVisibleBars(chart: Pick<OpenedChart, 'picture'>, expected: number): number {
  const count = visibleBars(chart);
  if (Math.abs(count - expected) > expected * TOLERANCE) {
    throw new Error(`${count} bars are visible and not ${expected}`);
  }
  return count;
}

/** The chart is live and shows its newest bar. Returns how many bars came after the first `loaded` ones. */
export function checkLive(
  { state, loader, picture }: Pick<OpenedChart, 'state' | 'loader' | 'picture'>,
  loaded: number,
): number {
  // A bar that came after the last frame is not on screen yet.
  picture.drawNow();
  const { length } = loader.bars;
  if (!state.live) {
    throw new Error('the chart is not live');
  }
  if (picture.layout?.visible?.to !== length - 1) {
    throw new Error('the newest bar is not visible');
  }
  return length - loaded;
}

/**
 * Each of these layers, given by its name in the legend and its number of plots, paints a value for every visible bar in
 * every plot. Counting would slow down the measured frames, so this draws one of its own, without the layers. It is the
 * last thing to do with a chart.
 */
export function checkLayers(chart: Pick<OpenedChart, 'picture' | 'host'>, layers: Record<string, number>): void {
  const painted = new Map<string | undefined, number>();
  for (const layer of chart.host.panes.flatMap(({ layers }) => layers)) {
    const { draw } = layer;
    layer.draw = (_, frame) => {
      let values = 0;
      const count = (x: number, y: number) => {
        if (x >= 0 && x <= frame.width && y >= 0 && y <= frame.height) {
          values++;
        }
      };
      const line = (points: ArrayLike<number>) => {
        for (let i = 0; i < points.length; i += 2) {
          count(points[i]!, points[i + 1]!);
        }
      };
      draw({ rect: count, line, fill() {}, axisLabel() {}, text() {} }, frame);
      painted.set(layer.legend?.(frame.to)?.label, values);
    };
  }
  chart.picture.drawNow();
  const bars = visibleBars(chart);
  for (const [name, plots] of Object.entries(layers)) {
    const values = painted.get(name) ?? 0;
    const expected = plots * bars;
    // Not `<`: without any visible bar, 0 values would do.
    if (values <= expected * (1 - TOLERANCE)) {
      throw new Error(`${name} painted ${values} of ${expected} values for ${bars} visible bars`);
    }
  }
}
