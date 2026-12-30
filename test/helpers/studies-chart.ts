import type { IndicatorsApi } from '../../src/indicators.ts';
import type { Profile, VolumeStudiesApi } from '../../src/indicators/volume-studies.ts';
import type { Frame, Layer, ModuleEntry, Painter } from '../../src/module-types.ts';
import type { Bar, Interval, SymbolInfo } from '../../src/types.ts';
import { FakeChart, themeOf } from './fake-module.ts';

export const at = (time: number, low: number, high: number, volume?: number): Bar => ({
  time,
  open: low,
  high,
  low,
  close: high,
  ...(volume !== undefined && { volume }),
});

export interface Box {
  readonly x: number;
  /** From the lowest price of the picture on: the prices are 0 at the bottom and 100 at the top. */
  readonly low: number;
  readonly high: number;
  readonly width: number;
  readonly color: string;
  readonly opacity: number | undefined;
}

interface Shown {
  readonly from?: number;
  readonly to?: number;
  readonly tickSize?: number;
  readonly interval?: Interval;
  readonly complete?: boolean;
  readonly barWidth?: number;
  readonly y?: (price: number) => number;
  readonly symbol?: Partial<SymbolInfo>;
}

/** A chart of 100 by 100 CSS pixels with one price on each. */
export class StudiesChart {
  readonly fake = new FakeChart();

  constructor(...modules: ModuleEntry[]) {
    this.fake.host.set(modules);
  }

  get api(): VolumeStudiesApi {
    return this.fake.host.apis.volumeStudies as VolumeStudiesApi;
  }

  /** What the study at this place of `active` shows. */
  profiles(place = 0): readonly Profile[] {
    const values = this.api.valuesOf(this.api.active[place]!);
    return values && 'profiles' in values ? values.profiles : [];
  }

  get indicators(): IndicatorsApi {
    return this.fake.host.apis.indicators as IndicatorsApi;
  }

  get errors(): string[] {
    return this.fake.errors.map(({ message }) => message);
  }

  /** What each layer of the prices draws and says. */
  frame(
    bars: readonly Bar[],
    {
      from = 0,
      to = bars.length - 1,
      tickSize = 1,
      interval = '1m',
      complete = true,
      barWidth = 10,
      y = (price) => 100 - price,
      symbol: info,
    }: Shown = {},
  ) {
    const symbol = {
      id: this.fake.state.current.symbol,
      name: 'Made up',
      tickSize,
      timezone: 'UTC',
      intervals: [interval],
      ...info,
    };
    const layers = this.fake.host.panes[0]!.layers as readonly Layer[];
    return layers.map((layer) => {
      const boxes: Box[] = [];
      const lines: { readonly points: number[]; readonly width: number; readonly color: string }[] = [];
      const painter: Painter = {
        rect: (x, top, width, height, color, opacity) =>
          void boxes.push({ x, low: 100 - top - height, high: 100 - top, width, color, opacity }),
        line: (points, width, color) => void lines.push({ points: Array.from(points), width, color }),
        fill() {},
        axisLabel() {},
        text() {},
      };
      layer.update?.({ bars, symbol, complete, interval, waited: 0 });
      layer.range?.(from, to);
      layer.draw(painter, {
        bars,
        from,
        to,
        width: 100,
        height: 100,
        barWidth,
        bodyWidth: 7,
        wickWidth: 1,
        legendHeight: 0,
        theme: themeOf('#000000'),
        x: (index: number) => index * 10 + 5,
        y,
        value: (top: number) => 100 - top,
        index: (x: number) => Math.round((x - 5) / 10),
      } satisfies Frame);
      const row = layer.legend?.(to) ?? null;
      return {
        boxes,
        lines,
        row,
        texts: row?.values.map(({ text }) => text),
        note: row?.note?.text,
        history: layer.history,
      };
    });
  }
}
