// The bars that a trader means, by a mouse, a finger and the keys: what is stored is what stood under the crosshair.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { volumeStudies, type Study, type VolumeStudiesApi } from '../../../../src/indicators/volume-studies.ts';
import type { LegendRow } from '../../../../src/module-types.ts';
import { DrawingChart } from '../../../helpers/drawings/drawn.ts';
import { TIMES } from '../../../helpers/drawings/frames.ts';
import { stubPage } from '../../../helpers/stub-page.ts';
import { at } from '../../../helpers/studies-chart.ts';

// In the year of the bars, which their dates leave out then.
beforeEach(() => void vi.useFakeTimers({ now: TIMES.at(-1)! }));
afterEach(() => void vi.useRealTimers());

/** Bar 89 is at x 445, and bars 45 to 99 are in view. */
const xOf = (bar: number) => 445 + (bar - 89) * 10;
/** The line above a range. */
const TOP = 140;
const fixed = (from: number, to: number) => ({ id: 'fixed', from: TIMES[from]!, to: TIMES[to]! }) as const;

function chartWith(...initial: Study[]) {
  const chart = new DrawingChart({}, volumeStudies({ controls: false, initial }));
  chart.paint({ bars: TIMES.map((time, i) => at(time, 50, 50, i)) });
  const api = chart.host.apis.volumeStudies as VolumeStudiesApi;
  return {
    chart,
    api,
    picked: () =>
      api.active.map((study) =>
        (study.id === 'fixed' ? [study.from, study.to] : study.id === 'anchoredVwap' ? [study.from] : []).map((time) =>
          TIMES.indexOf(time),
        ),
      ),
    note: () =>
      chart.host.panes[0]!.layers.map((layer) => layer.legend?.(99) as LegendRow | null).find((row) => row?.note)?.note
        ?.text,
    use(id: 'fixed' | 'anchoredVwap' = 'fixed') {
      api.use(id);
      chart.paint();
    },
    swipe(from: number, ...to: number[]) {
      chart.press(xOf(from), 200, true);
      chart.drag(...to.map((bar): [number, number] => [xOf(bar), 200]));
      chart.release(xOf(to.at(-1)!), 200);
    },
  };
}

test('a finger moves the crosshair by as much as it goes, and a tap anywhere takes the bar under the crosshair', () => {
  const { chart, use, swipe, picked, note } = chartWith();
  use();
  expect(note()).toBe('pick the first bar');
  // From the newest bar in view, eleven to the left, wherever the finger is.
  swipe(70, 65, 59);
  expect(note()).toBe('Tap anywhere to set the point');
  chart.click(xOf(50), 200, true);
  expect(note()).toBe('pick the last bar');
  swipe(70, 75);
  swipe(70, 66);
  chart.click(xOf(50), 200, true);
  // The second one began at the newest bar again.
  expect(picked()).toEqual([[88, 95]]);
});

test('a finger that taps without having moved the crosshair takes the bar under it', () => {
  const { chart, use, picked } = chartWith();
  use('anchoredVwap');
  chart.click(xOf(72), 200, true);
  expect(picked()).toEqual([[72]]);
});

test('the crosshair of a finger stays in the picture, and a swipe that is broken off moves nothing', () => {
  const { chart, use, swipe, picked, note } = chartWith();
  use('anchoredVwap');
  swipe(90, 20);
  chart.press(xOf(60), 200, true);
  chart.drag([xOf(80), 200]);
  chart.cancel('pointer');
  expect(note()).toBe('pick the first bar');
  swipe(60, 58);
  chart.click(xOf(90), 200, true);
  expect(picked()).toEqual([[45]]);
});

test('a mouse after a finger or the keys counts where it is', () => {
  const { chart, use, swipe, picked } = chartWith();
  use('anchoredVwap');
  swipe(70, 60);
  chart.over(xOf(80), 200);
  chart.click(xOf(80), 200);
  use('anchoredVwap');
  chart.key('ArrowLeft');
  chart.click(xOf(75), 200);
  expect(picked()).toEqual([[80], [75]]);
});

test('the keys: ten bars with Shift, never out of the picture, one point for a key that is held, and none with others', () => {
  const { chart, use, picked, api } = chartWith();
  expect(chart.key('ArrowLeft')).toBe(false);
  use();
  chart.key('ArrowLeft', { shiftKey: true });
  chart.key('ArrowRight');
  chart.key('ArrowUp');
  expect(chart.key('Enter')).toBe(true);
  chart.key('Enter', { repeat: true });
  expect(api.now.picking).not.toBeNull();
  for (const changes of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    expect(chart.key('Enter', changes)).toBe(false);
  }
  expect([chart.key('a'), api.active]).toEqual([false, []]);
  for (let i = 0; i < 9; i++) {
    chart.key('ArrowLeft', { shiftKey: true });
  }
  chart.key('Enter');
  expect(picked()).toEqual([[45, 90]]);
  use('anchoredVwap');
  for (const key of ['ArrowRight', 'ArrowRight', 'Enter']) {
    chart.key(key);
  }
  expect(picked()[1]).toEqual([99]);
});

test('an anchored VWAP takes one click, and a drag of the mouse takes none', () => {
  const { chart, use, picked } = chartWith();
  use('anchoredVwap');
  chart.pull([xOf(70), 200], [xOf(75), 200]);
  chart.click(xOf(60), 200);
  chart.click(xOf(65), 200);
  expect(picked()).toHaveLength(1);
});

test('after the first click a drag moves nothing, and the second click still counts', () => {
  const { chart, use, picked } = chartWith();
  use();
  chart.click(xOf(70), 200);
  vi.advanceTimersByTime(1000);
  chart.pull([xOf(80), 200], [xOf(85), 200]);
  expect(picked()).toEqual([]);
  chart.click(xOf(75), 200);
  expect(picked()).toEqual([[70, 75]]);
});

test('a drag of the mouse that ends where it began still waits for the last bar', () => {
  const { chart, use, picked, note } = chartWith();
  use();
  chart.press(xOf(70), 200);
  chart.drag([xOf(74), 200]);
  chart.drag([xOf(70), 200]);
  vi.advanceTimersByTime(1000);
  chart.release(xOf(70), 200);
  expect([picked(), note()]).toEqual([[], 'pick the last bar']);
  chart.click(xOf(73), 200);
  expect(picked()).toEqual([[70, 73]]);
});

test('Escape, another study and another symbol end the picking, and nothing is stored', () => {
  for (const end of ['escape', 'other', 'symbol'] as const) {
    const { chart, api, use, picked } = chartWith();
    use();
    chart.click(xOf(70), 200);
    if (end === 'escape') {
      chart.cancel('escape');
    }
    if (end === 'other') {
      api.use(null);
    }
    if (end === 'symbol') {
      chart.state.set({ ...chart.state.current, symbol: 'MSFT', info: { ...chart.state.current.info!, id: 'MSFT' } });
    }
    chart.paint();
    expect([end, api.now.picking, picked(), chart.isTaken]).toEqual([end, null, [], false]);
    expect(chart.key('Enter')).toBe(false);
  }
});

test('a range that is let go after Escape, or on another symbol, stays where it was', () => {
  const { chart, picked } = chartWith(fixed(70, 80));
  chart.click(xOf(75), TOP);
  chart.press(xOf(80), TOP);
  chart.drag([xOf(85), TOP]);
  chart.cancel('escape');
  expect(picked()).toEqual([[70, 80]]);
  chart.press(xOf(80), TOP);
  chart.drag([xOf(85), TOP]);
  const before = chart.state.current;
  chart.state.set({ ...before, symbol: 'MSFT', info: { ...before.info!, id: 'MSFT' } });
  chart.release(xOf(85), TOP);
  chart.state.set(before);
  chart.paint();
  expect(picked()).toEqual([[70, 80]]);
});

test('only Delete and Backspace alone delete the selected study, and only while it is selected', () => {
  const { chart, api, picked } = chartWith(fixed(70, 80));
  expect(chart.key('Delete')).toBe(false);
  chart.click(xOf(75), TOP);
  expect(chart.key('d')).toBe(false);
  for (const changes of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    expect(chart.key('Backspace', changes)).toBe(false);
  }
  expect(picked()).toHaveLength(1);
  // What was selected and is gone: a new one is not meant.
  api.remove(api.active[0]!);
  api.add(fixed(60, 65));
  chart.paint();
  expect([chart.key('Delete'), picked()]).toEqual([false, [[60, 65]]]);
});

test('a screen reader hears what to do and where the crosshair is', () => {
  const page = stubPage();
  const { chart, use } = chartWith();
  use();
  const root = page.createElement('div');
  const said = () => {
    vi.advanceTimersByTime(500);
    chart.host.elements.over.forEach((each) => root.append(each as never));
    return root.textContent;
  };
  expect(said()).toBe('Fixed range volume profile, pick the first bar');
  chart.key('ArrowLeft');
  chart.key('ArrowLeft');
  expect(said()).toBe('Dec 25, 01:00, $50');
  chart.key('Enter');
  expect(said()).toBe('pick the last bar');
  vi.unstubAllGlobals();
});
