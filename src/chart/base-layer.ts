import type { Layer, Painter } from '../module-types.ts';
import type { AxisLabel } from '../render/axis-labels.ts';
import { candleWidths } from '../render/candles.ts';
import { cssColors } from '../render/css-color.ts';
import { DrawList } from '../render/draw-list.ts';
import { axisFont } from '../render/overlay.ts';
import { createPainter, type PlacedText } from '../render/pane-painter.ts';
import type { Renderer } from '../render/renderer.ts';
import { buildScene, type DrawLayers } from '../render/scene.ts';
import type { Palette } from '../render/theme.ts';
import { PRICES } from '../scale/scale-in-use.ts';
import { AxisHold } from './axis-hold.ts';
import type { ChartDom } from './chart-dom.ts';
import type { ChartConfig } from './config.ts';
import { LabelSpacing, layoutFrame, type LayoutInput } from './frame-layout.ts';
import { KeptTicks } from './kept-ticks.ts';
import { paneFrames, type Drawn } from './pane-frame.ts';
import type { ViewState } from './view-state.ts';

export type BaseInput = Omit<LayoutInput, 'size' | 'view' | 'manualRange' | 'held' | 'before' | 'axisWidth'> & {
  palette: Palette;
  stale: boolean;
  config: Pick<ChartConfig, 'candles' | 'grid'>;
  legendHeight(pane: number): number;
  digits: number; // their width, by which another font is noticed
};

/** What is no order counts as the default. */
const placeOf = ({ order }: Layer) => (order === 'below' || order === 'front' ? order : 'above');

/** Draws the panes with their grid, layers and candles, and returns what the overlay has to match. */
export class BaseLayer {
  private readonly list = new DrawList();
  private readonly color = cssColors();
  private readonly spacing = new LabelSpacing();
  private readonly ticks = new KeptTicks();
  /** Of texts, in one font. */
  private widths = { digits: 0, font: '', of: new Map<string, number>() };
  readonly axisHold = new AxisHold();
  private readonly dom: ChartDom;
  private readonly renderer: Renderer;
  private readonly viewState: ViewState;
  private before = PRICES; // the scale of the last layout

  constructor(dom: ChartDom, renderer: Renderer, viewState: ViewState) {
    this.dom = dom;
    this.renderer = renderer;
    this.viewState = viewState;
  }

  draw({ palette, stale, legendHeight, digits, ...data }: BaseInput): Drawn {
    const { dom, viewState } = this;
    const { size, overlay } = dom;
    overlay.font = axisFont(palette.theme);
    const { bars, panes, config } = data;
    viewState.fit(0, bars.length); // start from the wanted view
    const {
      shown: { barWidth, rightOffset },
      manualRange: range,
    } = viewState;
    const around = [size.width, size.height, config, data.chosen, barWidth, rightOffset, range?.min, range?.max];
    const axisWidth = this.axisHold.atLeast(...around, bars.length, bars[0]?.time);
    const { font } = overlay;
    if (digits !== this.widths.digits || font !== this.widths.font || this.widths.of.size > 999) {
      this.widths = { digits, font, of: new Map() };
    }
    const { of } = this.widths;
    const widthOf = (text: string) => {
      let width = of.get(text);
      if (width === undefined) {
        of.set(text, (width = overlay.measureText(text).width));
      }
      return width;
    };
    const measure = () => {
      const { shown: view, manualRange, held } = viewState;
      const input = { ...data, size, view, manualRange, held, axisWidth, before: this.before };
      return layoutFrame(input, widthOf, this.spacing, this.ticks);
    };
    let layout = measure();
    // Keeping bars inside the plot can bring wider prices into view, which narrows the plot again.
    // Only a narrower plot goes round once more, so this ends.
    for (let width = Infinity; layout.width < width;) {
      width = layout.width;
      if (!viewState.fit(width, bars.length)) {
        break;
      }
      layout = measure();
    }
    this.before = layout.scale;
    viewState.settle(layout, data.tickSize);
    const { dpr } = size;
    const { wick, body } = candleWidths(layout.view.barWidth, dpr, config.candles.width);
    const widths = { bodyWidth: body / dpr, wickWidth: config.candles.wicks ? wick / dpr : 0 };
    const frames = paneFrames(layout, { bars, theme: palette.theme, ...widths, legendHeight });
    const labels: AxisLabel[] = [];
    const texts: PlacedText[] = [];
    const layers: Layer[][] = panes.map(() => []);
    const drawn = { layout, panes, layers, frames, labels, texts };
    const scene = { ...layout, dpr, bars, colors: palette, stale, config };
    const painterOf = (pane: number) => {
      const { width, height } = frames[pane]!;
      const area = { top: layout.panes[pane]!.top, width, height, dpr };
      const label: Painter['axisLabel'] = (value, text, color) => void labels.push({ pane, value, text, color });
      return createPainter(this.list, area, this.color, label, (text) => void texts.push(text));
    };
    const { type } = panes[0]!;
    const drawType = type && (() => type.layer.draw(painterOf(0), frames[0]!));
    buildScene(this.list, scene, this.drawLayers(drawn, layers, painterOf), drawType);
    // Only now, because it clears the canvases: until here a layer can throw, and the old picture is still whole.
    dom.fit();
    this.renderer.draw(dom.base, size.pixelWidth, size.pixelHeight, palette.background, this.list);
    // A module can keep its painter, and what it writes later belongs to no picture.
    return { ...drawn, labels: [...labels], texts: [...texts] };
  }

  /** `drawn` gets them, the front one last. Nobody has to read `order` again, where nothing could catch what it throws. */
  private drawLayers({ panes, frames }: Drawn, drawn: Layer[][], painterOf: (pane: number) => Painter): DrawLayers {
    return (pane, order) => {
      const painter = painterOf(pane);
      for (const place of order === 'below' ? ['below'] : ['above', 'front']) {
        for (const layer of panes[pane]!.layers) {
          if (placeOf(layer) !== place) {
            continue;
          }
          layer.draw(painter, frames[pane]!);
          drawn[pane]!.push(layer);
        }
      }
    };
  }
}
