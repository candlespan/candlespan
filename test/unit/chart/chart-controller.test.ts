import { describe, expect, test } from 'vitest';
import { resolveConfig } from '../../../src/chart/config.ts';
import { ChartController } from '../../../src/chart/chart-controller.ts';
import { layoutFrame } from '../../../src/chart/frame-layout.ts';
import { Selection } from '../../../src/chart/selection.ts';
import { ViewState } from '../../../src/chart/view-state.ts';
import { PRICES, type ChosenScale } from '../../../src/scale/scale-in-use.ts';
import { barAt } from '../../../src/scale/view.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import type { SymbolInfo } from '../../../src/types.ts';
import { generateBars } from '../../helpers/bars.ts';

/** 120 bars of 8 px in a chart of 800 by 500. The layout is that of the last call of `frame`. */
function setup(chosen: ChosenScale = {}) {
  const config = resolveConfig({});
  const viewState = new ViewState(config.view);
  const symbol: SymbolInfo = { id: 'AAPL', name: 'AAPL', tickSize: 0.01, timezone: 'UTC', intervals: ['1m'] };
  const data = { bars: generateBars(120), symbol };
  const layoutNow = () => {
    const { shown: view, manualRange, held } = viewState;
    return layoutFrame(
      {
        ...data,
        config,
        view,
        manualRange,
        held,
        tickSize: symbol.tickSize,
        symbolName: 'AAPL',
        before: PRICES,
        size: { width: 800, height: 500 },
        chosen,
        picked: null,
        panes: [{ layers: [] }],
        interval: '1m',
        timezone: 'UTC',
        language: { locale: 'en-US' },
      },
      (text) => text.length * 7,
    );
  };
  let layout = layoutNow();
  const shows = { crosshair: true };
  const controller = new ChartController({
    viewState,
    selection: new Selection(),
    data,
    layout: () => layout,
    invalidate() {},
    repaint() {},
    showsCrosshair: () => shows.crosshair,
    hasPriceAxis: () => true,
    hasOwnFormat: () => false,
  });
  return {
    controller,
    viewState,
    data,
    shows,
    layout: () => layout,
    frame: () => void (layout = layoutNow()),
    /** The bar that the crosshair names. */
    bar: () => controller.crosshair && barAt(viewState.shown, layout, data.bars.length, controller.crosshair),
  };
}

test('a long drag on a logarithm ends just above half a tick of the symbol', () => {
  const { controller, viewState, frame } = setup({ logarithm });
  viewState.manualRange = { min: 90, max: 110 };
  frame();
  controller.panBy(0, -1e6);
  expect(viewState.manualRange.min).toBeCloseTo(0.0051, 9);
});

test('there is no crosshair while its place is outside of the plot, as after a turn of the phone', () => {
  const { controller, layout } = setup();
  const { width, height } = layout();
  expect(controller.hasCrosshair()).toBe(false);
  for (const [x, y, isSeen] of [
    [width - 1, height - 1, true],
    [width, 50, false],
    [300, height, false],
    [0, 0, true],
    // A finger can leave the chart on its way up.
    [-1, 50, false],
    [300, -1, false],
  ] as const) {
    controller.setCrosshair({ x, y });
    expect(controller.hasCrosshair()).toBe(isSeen);
  }
});

describe('the crosshair without a pointer', () => {
  test('begins at the last bar and at its close, then goes by bars and keeps its height', () => {
    const { controller, data, layout, bar } = setup();
    controller.moveCrosshair(-1);
    expect(bar()).toBe(119);
    const { y } = controller.crosshair!;
    expect(layout().panes[0]!.axis!.value(y)).toBeCloseTo(data.bars[119]!.close, 9);
    controller.moveCrosshair(-1);
    expect(bar()).toBe(118);
    controller.moveCrosshair(-10);
    expect(bar()).toBe(108);
    controller.moveCrosshair(1);
    expect([bar(), controller.crosshair!.y]).toEqual([109, y]);
  });

  test('goes on from where a pointer has left it, and begins anew after one beside the plot', () => {
    const { controller, layout, bar } = setup();
    controller.setCrosshair({ x: 300, y: 50 });
    const pointed = bar()!;
    controller.moveCrosshair(1);
    expect([bar(), controller.crosshair!.y]).toEqual([pointed + 1, 50]);
    controller.setCrosshair({ x: layout().width + 10, y: 50 });
    controller.moveCrosshair(1);
    expect(bar()).toBe(119);
  });

  test('begins at the last bar in sight, and shows all of it', () => {
    const { controller, viewState, frame, bar } = setup();
    controller.panBy(50 * 8 + 2, 0); // the last quarter of bar 74 is cut
    frame();
    controller.moveCrosshair(1);
    expect(bar()).toBe(74);
    expect(viewState.shown.rightOffset).toBeCloseTo(-45, 9);
  });

  test('begins at the last bar in sight also when older ones have come since the last frame', () => {
    const { controller, data, frame, bar } = setup();
    const { bars } = data;
    data.bars = bars.slice(-40);
    frame();
    data.bars = bars;
    controller.moveCrosshair(-1);
    expect(bar()).toBe(119);
  });

  test('the chart follows it at both sides, as far as there are bars', () => {
    const { controller, viewState, layout, bar } = setup();
    controller.moveCrosshair(0);
    const inPlot = Math.floor(layout().width / 8);
    // No frame between two of them, as with a key that is held.
    for (let i = 0; i < 119; i++) {
      controller.moveCrosshair(-1);
      expect(bar()).toBe(118 - i);
      expect(controller.crosshair!.x).toBeGreaterThanOrEqual(4);
    }
    expect(viewState.shown.rightOffset).toBeCloseTo(layout().width / 8 - 120, 9);
    controller.moveCrosshair(-10);
    expect(bar()).toBe(0);
    expect(viewState.shown.rightOffset).toBeCloseTo(layout().width / 8 - 120, 9);
    controller.moveCrosshair(inPlot);
    expect(bar()).toBe(inPlot);
    expect(controller.crosshair!.x).toBeCloseTo(layout().width - 4, 9);
    controller.moveCrosshair(1000);
    expect([bar(), viewState.shown.rightOffset]).toEqual([119, 0]);
  });

  test('stays inside of a range that was scaled by hand', () => {
    const { controller, viewState, layout, frame, bar } = setup();
    for (const [range, y] of [
      [{ min: 1, max: 2 }, 0],
      [{ min: 1000, max: 2000 }, layout().height - 1],
    ] as const) {
      controller.setCrosshair(null);
      viewState.manualRange = range;
      frame();
      controller.moveCrosshair(1);
      expect([bar(), controller.crosshair!.y]).toEqual([119, y]);
    }
  });

  test('is not there while it is off, and not moved under something that is held', () => {
    const { controller, viewState, layout, shows } = setup();
    shows.crosshair = false;
    controller.moveCrosshair(-1);
    expect(controller.crosshair).toBeNull();
    shows.crosshair = true;
    viewState.held = { layer: { draw() {} }, axis: layout().panes[0]!.axis! };
    controller.moveCrosshair(-1);
    expect(controller.crosshair).toBeNull();
  });

  test('without a bar nothing happens', () => {
    const { controller, data } = setup();
    data.bars = [];
    controller.moveCrosshair(-1);
    expect(controller.crosshair).toBeNull();
  });
});
