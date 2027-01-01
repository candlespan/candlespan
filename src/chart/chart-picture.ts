import { BarSnapshot } from '../bar-snapshot.ts';
import { focusedIn } from '../controls/element.ts';
import type { LegendLook, PaneRows } from '../controls/legend-view.ts';
import { delayedText } from '../data/delayed.ts';
import { ModuleFailure } from '../host/attached-module.ts';
import type { CrosshairAt, Layer } from '../module-types.ts';
import { isThrown, reasonOf } from '../reason-of.ts';
import type { Drawable } from '../render/frame-scheduler.ts';
import { axisFont, drawOverlay } from '../render/overlay.ts';
import { cssColor } from '../render/rgba.ts';
import { LINEAR } from '../scale/scale-in-use.ts';
import { barAt } from '../scale/view.ts';
import { weekFromSunday } from '../time/hours.ts';
import { ChartError } from '../types.ts';
import { AccessibleName } from './accessible-name.ts';
import { BaseLayer } from './base-layer.ts';
import type { ChartDom } from './chart-dom.ts';
import { shownWith, type Shown } from './chart-state.ts';
import { CROSSHAIR, legendShare } from './config.ts';
import { hasCandle, type FrameLayout } from './frame-layout.ts';
import { LayerData } from './layer-data.ts';
import { LegendRows, type Note } from './legend-rows.ts';
import { legendLook, showQuote, showState } from './legend.ts';
import { messageRows } from './module-messages.ts';
import { OlderBars } from './older-bars.ts';
import { PaneElements, type Places } from './pane-elements.ts';
import type { Drawn } from './pane-frame.ts';
import { legendRowsOf, notesOf, paneRows } from './pane-rows.ts';
import { futureOf, type PaneSource } from './panes.ts';
import type { PictureDependencies } from './picture-types.ts';
import { FormatFailure } from './price-format.ts';
import { isLive, KeptQuotes, type Quoted, type Quotes } from './quotes.ts';
import { Readouts, SpokenBar } from './readout.ts';
import { same } from './state-store.ts';
import { zoneNote } from './zone-note.ts';

const NO_MODULES: readonly PaneSource[] = [{ layers: [] }];

/**
 * Everything a chart shows, built in one frame from the same bars.
 * Layers and formats are foreign code and may change the chart while it is drawn. So a frame reads the chart once at
 * its start, writes the texts after the last foreign call, and shows nothing if the bars are others by then.
 */
export class ChartPicture implements Drawable {
  drawn: Drawn | null = null; // of the last drawn base layer
  shown: Shown | null = null; // in the last frame, null while there is no picture with a bar
  private readonly chart: PictureDependencies;
  private readonly baseLayer: BaseLayer;
  private readonly rows: LegendRows;
  private readonly elements: PaneElements;
  private readonly accessibleName: AccessibleName;
  private readonly spokenBar: SpokenBar;
  older = new OlderBars();
  readonly watchers = new Set<() => void>(); // of every frame, also of one that shows nothing
  readonly readouts = new Readouts(() => this.chart.scenery().options.onReadout);
  private readonly snapshot = new BarSnapshot();
  private readonly layerData = new LayerData();
  private baseChanged = true;
  private legendHeights: number[] = []; // that modules have read from the frames in `drawn`, by pane
  private legendRoom: { key: readonly unknown[]; share: number } = { key: [], share: 0 }; // that the prices of the last frame have left free
  private readonly kept = new KeptQuotes();
  private digits = 0; // their width in the last frame
  private own: CrosshairAt | null = null; // the crosshair of this chart in the last frame
  private drawFailure: string | null = null; // why the last frame could not be drawn
  private sized = false; // once it had a size, or the console was told that it has none
  private formatReported = false; // outside of a frame, so the next one that fails for it does not report it again
  private destroyed = false;

  constructor(chart: PictureDependencies) {
    const { dom, renderer, viewState } = (this.chart = chart);
    this.baseLayer = new BaseLayer(dom, renderer, viewState);
    this.rows = new LegendRows(dom);
    this.elements = new PaneElements(dom);
    this.spokenBar = new SpokenBar(dom.root);
    // Only the name has the newest price at once: the legend says what is drawn.
    // A failed draw took the price out of the name, and it stays out until a frame is drawn again.
    this.accessibleName = new AccessibleName(dom.root, () => {
      if (this.drawFailure !== null) {
        return;
      }
      try {
        this.accessibleName.show(this.quotes().name);
      } catch (error) {
        this.fail(error);
      }
    });
  }

  get view(): ChartDom['view'] {
    return this.chart.dom.view;
  }

  get layout(): FrameLayout | null {
    return this.drawn?.layout ?? null;
  }

  destroy(): void {
    this.destroyed = true;
    this.accessibleName.destroy();
    this.readouts.destroy();
    this.rows.destroy();
    this.elements.destroy();
    this.chart.frames.cancel(this);
  }

  invalidate(): void {
    this.baseChanged = true;
    this.repaint();
  }

  /** The base layer stays as it is. */
  repaint(): void {
    if (!this.destroyed) {
      this.chart.frames.request(this);
    }
  }

  /** For what must not wait for a frame, which would come after the next paint. */
  drawNow(): void {
    this.baseChanged = true;
    this.chart.frames.cancel(this);
    this.draw();
  }

  /** The loader has changed its list in place, from this bar on. */
  barsChanged(from?: number): void {
    this.layerData.changed();
    this.snapshot.invalidate(from);
    this.invalidate();
  }

  /** Of another symbol, that only these layers show. */
  otherChanged(layers: readonly Layer[]): void {
    this.layerData.tellAgain(layers);
    this.invalidate();
  }

  /** The loader has replaced all bars, and the picture still has the old ones. */
  barsReplaced(): void {
    this.layerData.changed();
    this.accessibleName.release();
    this.drawNow();
  }

  /** The held price of a focused chart would be the only one that is still in the old format. */
  formatChanged(): void {
    this.formatReported = false;
    this.layerData.retry();
    this.accessibleName.release();
  }

  /** Outside of a frame. The next frame most likely fails for the same reason, and one report is enough. */
  formatFailed(failure: FormatFailure): void {
    if (this.drawFailure !== null || this.formatReported) {
      return;
    }
    this.formatReported = true;
    this.report(failure.cause);
  }

  /** Before another symbol is loaded. A hidden chart, or a frame that is being drawn, would keep the old prices. */
  clear(): void {
    this.drawFailure = null;
    this.layerData.cleared();
    this.older = new OlderBars();
    // Input can come before the next frame, and the price axis would keep the range of the old symbol.
    this.drawn = null;
    this.empty();
    // Last: it runs code of the page.
    this.readouts.clear();
  }

  /** Of the newest panes. Each is seen once a frame has given it a place. */
  setElements(panes: readonly PaneSource[]): void {
    this.elements.set(panes);
  }

  /** What lies over the plot lets every press through. What has to be read stands beside it. */
  setInert(inert: boolean): void {
    const { root } = this.chart.dom;
    const parts = [this.elements.container, this.rows.main];
    // Before that, or it would be nowhere.
    if (inert && parts.some((part) => part.contains(focusedIn(root)))) {
      root.focus({ preventScroll: true });
    }
    this.elements.setInert(inert);
    this.rows.setInert(inert);
  }

  /** What stands there without a frame. */
  showTexts(): void {
    this.showState();
    this.showQuotes(this.quotes());
    this.showRows([]);
  }

  showState(): void {
    const scenery = this.chart.scenery();
    showState(this.chart.dom, scenery, this.drawFailure);
    if (!isLive(scenery.state)) {
      this.readouts.stop();
    }
  }

  draw(): void {
    const { now } = this.chart.others;
    if (now) {
      now.during(() => this.drawAll());
    } else {
      this.drawAll();
    }
    for (const tell of [...this.watchers]) {
      tell();
    }
  }

  private drawAll(): void {
    // Every failure takes one module out, so there cannot be more of them, unless the page answers them with new ones.
    // Then this frame has the candles alone, and the next one tries again: the page goes on, and so does the price.
    const most = this.chart.scenery().options.modules?.length ?? 0;
    for (let failures = 0; !this.destroyed; failures++) {
      const withoutModules = failures > most;
      try {
        if (this.render(withoutModules) === 'again') {
          continue;
        }
        if (withoutModules) {
          this.invalidate();
        }
        return this.chart.rendered(this.own);
      } catch (error) {
        // A layer may have destroyed the chart first, and after that nothing is reported.
        if (this.destroyed) {
          return;
        }
        if (!isThrown(error, ModuleFailure)) {
          return this.fail(error);
        }
        this.chart.remove(error);
      }
    }
  }

  /** The first bar that is needed. */
  oldestNeeded(): number {
    const { viewState, loader } = this.chart;
    const inView = viewState.oldestNeeded(loader.bars, this.layout?.width ?? 0, this.older.history);
    // Without the base of a picked day a new login would show prices for a moment.
    return Math.min(inView, this.older.base);
  }

  /** 'again': a logarithm that worked for the range has failed for a price, and shapes are missing. Its module is out. */
  private render(withoutModules: boolean, settled = false): 'again' | void {
    const { dom, loader } = this.chart;
    const { size } = dom;
    // Without a size nothing can be redrawn, and what is left would be old by the time it shows.
    if (!size.pixelWidth || !size.pixelHeight) {
      dom.clear();
      this.elements.hide();
      this.showQuotes(this.quotes());
      this.showRows([]);
      this.readouts.show(null);
      // Nobody could see it. But a new chart gets its size only after the first frame.
      if (this.sized) {
        this.chart.places()?.end();
      }
      if (!this.sized && size.width && loader.bars.length) {
        this.sized = true;
        const cause = 'Give its element a `height`, a `min-height` alone is not enough';
        console.warn(`candlespan: the chart has no height, so nothing is drawn. ${cause}`);
      }
      return;
    }
    this.sized = true;
    const { bars: list, symbol, complete } = loader;
    const { options, state, palette, language, ...scenery } = this.chart.scenery();
    const { interval } = options;
    // Its `changedFrom` is about the copy that the layers had before, so none may be read without telling them.
    const bars = this.snapshot.read(list);
    const panes = withoutModules ? NO_MODULES : scenery.panes;
    const { type } = panes[0]!;
    // Safari goes on with the fallback of a font that was missing until it is told another one.
    dom.overlay.font = '1px serif';
    dom.overlay.font = axisFont(palette.theme);
    const digits = dom.overlay.measureText('0123456789').width;
    // A web font that has arrived since the last frame can need a wider axis.
    const redraws = this.baseChanged || !this.layout || digits !== this.digits;
    this.digits = digits;
    // Before the layers run: one may ask for another frame.
    this.baseChanged = false;
    if (this.drawFailure !== null) {
      this.layerData.retry();
    }
    this.layerData.update(
      panes,
      bars.length ? { bars, symbol: symbol!, complete, interval, changedFrom: this.snapshot.changedFrom } : null,
    );

    const chosen = withoutModules ? LINEAR : this.chart.others.scale(scenery.scale, panes);
    const exchange = symbol?.timezone ?? 'UTC';
    const fromSunday = weekFromSunday(symbol?.hours);
    const look = {
      bars,
      interval,
      language,
      locale: language.locale,
      tickSize: symbol?.tickSize ?? 1,
      symbolName: symbol?.name ?? options.symbol,
      chosen,
      picked: this.older.pick(chosen, {
        bars,
        complete,
        interval,
        timezone: exchange,
        fromSunday,
      }),
      timezone: options.timezone ?? exchange,
      stale: state.kind === 'ready' && !state.live,
      config: options,
    };
    if (redraws) {
      // One that throws must not leave the old layout behind.
      this.drawn = null;
      this.legendHeights = [];
      const legendHeight = (pane: number) => (this.legendHeights[pane] ??= this.rows.heights[pane] ?? 0);
      this.drawn = this.baseLayer.draw({
        ...look,
        panes,
        palette,
        legendHeight,
        digits,
        legendRoom: this.legendRoom.share,
      });
    }
    const drawn = this.drawn!;
    const { layout, frames, labels, texts } = drawn;
    // There is none while the bars of another interval load.
    const held = frames[0] && scenery.cross(frames[0]);
    const crosshair = held === undefined ? (options.crosshair ? scenery.crosshair : null) : held;
    const ahead = futureOf(panes);
    const place = crosshair && barAt(layout.view, layout, bars.length, crosshair, ahead ? Infinity : undefined);
    // Right of the last bar the texts are those of the last one.
    const index = place === null ? null : Math.min(place, bars.length - 1);
    const { covered } = this.rows;
    drawOverlay(dom.overlay, {
      ...layout,
      ...look,
      // One that a module holds is for the keys, which would work blind without it.
      config: { ...options, crosshair: options.crosshair || (held && CROSSHAIR) || false },
      frames,
      labels,
      texts,
      covered,
      dpr: size.dpr,
      // As the canvas below has it: a translucent one would make the numbers on the tags translucent too.
      theme: { ...palette.theme, background: cssColor(palette.background, 1) },
      tagColor: cssColor(palette.text, 1),
      tickColor: palette.controls['muted-foreground'],
      popover: palette.controls.popover,
      crosshair:
        place === null ? null : { ...crosshair!, index: place, future: place === index ? undefined : ahead!(place) },
    });
    const all = paneRows(panes, layout, index ?? bars.length - 1);
    const rows = legendRowsOf(all, options.legend);
    const at = index === null || crosshair!.linked ? null : crosshair;
    const [main] = frames;
    this.own = at && { index: place!, price: main && at.y < main.height ? main.value(at.y) : null };
    const places: Places = withoutModules ? new Map() : this.elements.ask(drawn, at, look.tickSize);
    const needsOlder = this.older.needed(layout, bars.length, panes);
    const quotes = this.quotes({ bars, symbol }, index);
    const { bar } = quotes.quote;
    const change =
      options.legend && options.legend.prices && bar ? layout.panes[0]!.relative?.tag(bar.close) : undefined;
    const isWhole = layout.panes[0]!.axis?.works ?? true;
    // One of the calls above, or below, may have set another type. Then the next frame says what it shows.
    // Without modules the candles stand there, whatever type the modules have by now.
    const isShown = () => withoutModules || this.chart.scenery().panes[0]!.type === type;
    // The scale is the drawn one, also when a module sets it again in every frame. The page can have written its date.
    const zone = zoneNote(scenery.page.timezone, options.timezone, symbol?.timezone);
    const late = delayedText(symbol, language);
    const notes = layout.visible ? notesOf(isShown() ? type : undefined, layout.scale, zone, late, look, change) : [];

    // One that changed the symbol has emptied the chart, set its texts and asked for a frame, but the rest of this one
    // still drew the old bars. A reload keeps its bars, and so its picture.
    if (this.destroyed || loader.bars !== list) {
      this.drawn = null;
      dom.clear();
      return this.elements.hide();
    }
    if (!isWhole) {
      this.baseChanged = true;
      return 'again';
    }
    if (this.drawFailure !== null) {
      this.drawFailure = null;
      this.showState();
    }
    this.showQuotes(quotes);
    this.spokenBar.show(at?.byKey ? quotes.quote : null);
    const { messages } = this.chart.scenery();
    this.showRows(rows, notes);
    // A row that gives the focus away runs code of the page, and that may have changed the symbol.
    if (this.destroyed || loader.bars !== list) {
      return;
    }
    if (!settled && this.takeRoom(layout, rows, index === null)) {
      this.baseChanged = true;
      return this.render(withoutModules, true);
    }
    this.rows.fade(crosshair, (box) => hasCandle(layout, bars, box));
    this.elements.show(places, size.dpr);
    if (this.rows.covered !== covered) {
      this.repaint();
    }
    const isOther = this.legendHeights.some((height, pane) => height !== (this.rows.heights[pane] ?? 0));
    this.baseLayer.axisHold.drawn(size.width - layout.width, isOther);
    if (isOther) {
      this.invalidate();
    }
    const before = this.shown;
    if (!layout.visible) {
      this.shown = null;
    } else if (isShown()) {
      this.shown = shownWith(type, layout.scale);
    }
    const isNew = !same(this.shown, before);
    const wanted = this.chart.places();
    const wantsOlder =
      !!bars.length &&
      !!wanted?.settle(layout, { bars, interval, complete, tickSize: look.tickSize, future: ahead, fromSunday });
    if (!bars.length && state.kind !== 'loading') {
      wanted?.end();
    }
    // Last: they run code of the datafeed and of the page, which may change the chart.
    if (needsOlder || wantsOlder) {
      loader.needOlder();
    }
    if (loader.bars === list) {
      this.chart.others.now?.drawn(layout, bars);
    }
    if (isNew) {
      this.chart.shownChanged();
    }
    // One of them can have changed the symbol.
    if (this.destroyed || loader.bars !== list) {
      return;
    }
    const own = [...messageRows(messages, language), ...notes].map(({ label }) => label);
    const read = all.flatMap((pane) => pane.rows)[0]?.view.read(all, language);
    this.readouts.show(
      quotes.read && { ...quotes.read, rows: read?.rows ?? [], notices: [...own, ...(read?.notices ?? [])] },
    );
    if (needsOlder || wantsOlder || held !== undefined || this.chart.viewState.held || loader.bars !== list) {
      return;
    }
    const spare = this.older.spare(layout, bars, panes, options.view.maxBars);
    // A layer that was asked can have changed the symbol.
    if (spare && !this.destroyed && loader.bars === list) {
      loader.dropOldest(spare);
    }
  }

  /**
   * Whether the legend needs another share of the height than the frame has left free for it. Not because of the bar
   * under the crosshair: the prices would move under the pointer.
   */
  private takeRoom({ panes }: FrameLayout, rows: readonly PaneRows[], isLatest: boolean): boolean {
    const { width, height } = this.chart.dom.size;
    const { options } = this.chart.scenery();
    const key = [options, width, height, ...rows.map((pane) => pane.rows.length)];
    if (!isLatest && same(key, this.legendRoom.key, 1)) {
      return false;
    }
    const { share } = this.legendRoom;
    this.legendRoom = { key, share: legendShare(options, height, panes[0]!.height, this.rows.room) };
    return share !== this.legendRoom.share;
  }

  /** A half-drawn chart could pair old candles with new prices, so it shows nothing but the reason. */
  private fail(error: unknown): void {
    const isFormat = isThrown(error, FormatFailure);
    const cause = isFormat ? error.cause : error;
    const reported = this.drawFailure !== null || (isFormat && this.formatReported);
    this.formatReported = false;
    this.drawn = null;
    this.empty();
    this.drawFailure = reasonOf(cause);
    this.showState();
    if (!reported) {
      this.report(cause);
    }
    this.readouts.show(null);
    this.chart.places()?.end();
    this.chart.shownChanged();
  }

  private report(cause: unknown): void {
    this.chart.report(new ChartError('render-failed', `Cannot draw the chart: ${reasonOf(cause)}`, { cause }));
  }

  /**
   * No price stays, also not in the texts and the name. The rows and the elements first: they may move the focus, which
   * asks for texts. What the modules say stays, and the state says what they have chosen.
   */
  private empty(): void {
    const { dom, loader, scenery } = this.chart;
    const { symbol, interval } = scenery().options;
    this.shown = null;
    this.showRows([]);
    this.rows.fade(null);
    this.elements.hide();
    dom.clear();
    dom.legend.textContent = '';
    this.accessibleName.show({ name: loader.symbol?.name ?? symbol, interval });
    this.spokenBar.show(null);
  }

  /** Runs the format of the page. */
  private quotes(
    { bars, symbol }: Pick<Quoted, 'bars' | 'symbol'> = this.chart.loader,
    index: number | null = null,
  ): Quotes {
    const { options, state, language } = this.chart.scenery();
    const {
      now,
      dom: { overlay },
    } = this.chart;
    const { plot } = this.legendLook();
    return this.kept.of(
      { bars, symbol, options, state, language, now, isRead: this.readouts.wanted, overlay, plot },
      index,
      this.digits,
    );
  }

  private showQuotes({ legend, name }: Quotes): void {
    // The format works again, and whatever makes it fail after this is news.
    if (name.price !== undefined) {
      this.formatReported = false;
    }
    showQuote(this.chart.dom.legend, legend, this.chart.scenery().palette.theme);
    this.accessibleName.show(name);
  }

  private legendLook(): LegendLook {
    const { options, palette } = this.chart.scenery();
    const { width, height } = this.chart.dom.size;
    return legendLook(options, palette, {
      width,
      height,
      axisWidth: this.layout ? width - this.layout.width : Infinity,
    });
  }

  /** What modules say is always there, so that a trader knows what is missing. */
  private showRows(panes: readonly PaneRows[], picture: readonly Note[] = []): void {
    const { messages, language, palette } = this.chart.scenery();
    const { theme, controls } = palette;
    const main = { top: 0, height: this.chart.dom.size.height, rows: [] };
    this.rows.show(
      { messages: messageRows(messages, language), picture },
      panes.length ? panes : [main],
      this.legendLook(),
      { theme, noteLine: controls.border, language },
    );
  }
}
