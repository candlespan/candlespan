import type { Frame, Hold, InputChart, InputGesture, InputPoint, PointerAt } from '../module-types.ts';
import { Around } from './around.ts';
import type { PointInput } from './types.ts';

/** A pointer that went down in the plot, until it is up. */
interface Press {
  readonly at: PointerAt;
  readonly frame: Frame; // that `at` was read from
  readonly touch: boolean;
  hold: Hold | null;
  dragged: boolean;
  edge: boolean; // of its last move
  moves: boolean; // while the `move` of `hold` runs
  ended: string | null;
}

/** Where `cross` holds the crosshair. `first` is the time of the first bar, from which `index` counts. */
interface Cross {
  readonly index: number;
  readonly value: number;
  readonly first: number;
}

/**
 * Every press in the plot of the main pane is for the input, one on an axis or in another pane is for the chart. Every
 * function of the input is foreign code, and may end the press or the input before it returns.
 */
export class PointGesture implements InputGesture {
  private readonly input: PointInput;
  private readonly chart: InputChart;
  private readonly around: Around;
  private current: Press | null = null;
  private place: Cross | null = null;
  private overFrame: Frame | null = null; // while the mouse is over the plot, the last one that was told

  constructor(input: PointInput, chart: InputChart) {
    this.input = input;
    this.chart = chart;
    this.around = new Around(chart);
  }

  /** From the press on, whoever has the drag. */
  grabs(): boolean {
    return this.current !== null;
  }

  /** A second finger can join a drag, which it ends. */
  takes(): boolean {
    return Boolean(this.current?.ended);
  }

  cursorAt(point: InputPoint): string | undefined {
    return this.inPlot(point, false) ? (this.input.cursor ?? 'crosshair') : undefined;
  }

  over(point: InputPoint | null): void {
    const { overFrame } = this;
    const here = point && this.inPlot(point, false);
    if (here) {
      this.overFrame = here.frame;
    } else if (overFrame) {
      this.overFrame = null;
    } else {
      return;
    }
    this.input.move?.(here && here.at, (here?.frame ?? overFrame)!);
  }

  press(point: InputPoint, touch: boolean): void {
    this.cancel('pointer'); // the release of the one before got lost
    const here = this.inPlot(point, touch);
    if (!here) {
      return;
    }
    const isSpent = this.around.spent();
    this.current = {
      ...here,
      touch,
      hold: null,
      dragged: false,
      edge: false,
      moves: false,
      ended: isSpent ? 'spent' : null,
    };
    if (!isSpent) {
      this.chart.hold(true);
    }
  }

  /** The press became a drag. False: it is one of the chart. */
  drag(): boolean {
    const press = this.current;
    if (!press) {
      return false;
    }
    if (press.ended !== null || press.dragged) {
      return true;
    }
    press.dragged = true;
    const hold = this.input.drag?.(press.at, press.frame);
    if (press.ended !== null) {
      hold?.cancel(press.ended);
      return true;
    }
    if (hold) {
      press.hold = hold;
      return true;
    }
    this.current = null;
    this.chart.hold(false);
    return false;
  }

  move(point: InputPoint): void {
    const press = this.current;
    if (!press?.hold) {
      return;
    }
    const here = this.chart.at(point, press.touch);
    if (!here) {
      return void this.cancel('picture');
    }
    const { hold } = press;
    press.edge = here.edge;
    press.moves = true;
    hold.move(here);
    press.moves = false;
    // The scale has failed in there. Only now: the module may have written what it got from it, and has to put that back.
    if (press.ended === 'picture') {
      hold.cancel('picture');
    }
  }

  /** Whether the input has it. A finger that has rested presses too. */
  release(point: InputPoint): boolean {
    const press = this.current;
    this.current = null;
    if (!press) {
      return false;
    }
    if (press.ended !== null) {
      return true;
    }
    const here = this.chart.at(point, press.touch);
    const { at, frame, dragged, edge } = press;
    const hold = this.stop(press, 'pointer');
    if (!here) {
      hold?.cancel('picture');
    }
    // The value of the last move counts. If that was cut at the end of the scale, it must not pass for a chosen one.
    else if (dragged) {
      hold?.release({ ...here, edge: edge || here.edge });
    } else {
      this.input.press(at, frame);
    }
    return true;
  }

  cancel(reason: string): boolean {
    if (reason === 'interval') {
      this.place = null;
    }
    const press = this.current;
    // The pointer is gone, or nobody listens to it any more. After every other end it is still down.
    if (reason === 'pointer' || reason === 'input') {
      this.current = null;
    }
    if (!press || press.ended !== null) {
      return false;
    }
    const hold = this.stop(press, reason);
    // `move` tells it of a scale that has failed in there, once it has returned.
    if (!press.moves || reason !== 'picture') {
      hold?.cancel(reason);
    }
    return true;
  }

  /** The input hears of it last: it may take the input again. */
  end(reason: string, told: boolean): void {
    this.place = null;
    this.around.end();
    this.cancel(reason);
    if (told) {
      this.input.cancel(reason);
    }
  }

  cross(at: { readonly index: number; readonly value: number } | null): void {
    const { place } = this;
    const first = this.chart.frame()?.bars[0]?.time;
    const next = at && first !== undefined ? { index: at.index, value: at.value, first } : null;
    if (next?.index === place?.index && next?.value === place?.value && next?.first === place?.first) {
      return;
    }
    this.place = next;
    this.chart.repaint();
  }

  /** By the bar that it was said of: older bars give that one another number. */
  crossOn({ bars, width, height, ...frame }: Frame): InputPoint | null | undefined {
    const { place } = this;
    if (!place) {
      return;
    }
    const moved = bars.findIndex(({ time }) => time === place.first);
    this.place = moved < 0 ? null : { ...place, index: place.index + moved, first: bars[0]!.time };
    if (!this.place) {
      return;
    }
    const [x, y] = [frame.x(this.place.index), frame.y(this.place.value)];
    return x >= 0 && x < width && y >= 0 && y < height ? { x, y } : null;
  }

  leaves(event: KeyboardEvent): boolean {
    return this.around.leaves(event);
  }

  private inPlot(point: InputPoint, touch: boolean): Pick<Press, 'at' | 'frame'> | null {
    const frame = this.chart.frame();
    const isInside = frame && point.x >= 0 && point.x < frame.width && point.y >= 0 && point.y < frame.height;
    const at = isInside ? this.chart.at(point, touch) : null;
    return at && { at, frame: frame! };
  }

  /** Returns the hold that has to hear of it. It is told last, and never of a second end. */
  private stop(press: Press, reason: string): Hold | null {
    const { hold } = press;
    press.ended = reason;
    press.hold = null;
    this.chart.hold(false);
    return hold;
  }
}
