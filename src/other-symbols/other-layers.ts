import type { Frame, Layer, LegendRow, LegendRows, OtherPrices, Painter, PointerAt } from '../module-types.ts';
import type { LayerOwner, LayersByPane, OthersChart } from '../other-rules.ts';
import type { Other } from '../scale/others.ts';
import { scaleWith } from '../scale/percent.ts';
import { barText } from '../scale/relative-rules.ts';
import type { ChosenScale, RelativeTexts, ScaleAbout } from '../scale/scale-in-use.ts';
import type { PriceLabels } from '../types.ts';
import { matchBars, type Match } from '../time/match.ts';
import { LoadedSymbol } from './loaded-symbol.ts';
import { otherRow, quoteAt, type OtherFacts, type Quote } from './other-row.ts';
import { frameIn, hitIn, painterIn } from './own-prices.ts';
import { PeriodEnd } from './period-end.ts';
import { HALF, tagsApart } from './tags-apart.ts';

/** The row has the whole of it. */
const LONGEST_NAME = 12;
const NAME_GAP = 6;

type Update = Parameters<NonNullable<Layer['update']>>[0];

/** A layer in the prices of its symbol, as the chart calls it: in and out go the prices of the axis. */
class OtherLayer implements Layer, OtherPrices {
  readonly other = this; // the chart hands it on, and so it is found again
  readonly symbol: LoadedSymbol;
  readonly owner: LayerOwner;
  private readonly layer: Layer;
  private readonly prices: OtherPrices;
  private readonly all: OtherLayers;
  private readonly known = new Map<number, number | null>(); // in this frame
  private data: Update | null = null;
  private match: Match | null = null;

  constructor(layer: Layer, prices: OtherPrices, symbol: LoadedSymbol, owner: LayerOwner, all: OtherLayers) {
    this.layer = layer;
    this.prices = prices;
    this.symbol = symbol;
    this.owner = owner;
    this.all = all;
  }

  get order(): Layer['order'] {
    return this.layer.order;
  }

  get history(): Layer['history'] {
    return this.layer.history;
  }

  needsBefore(time: number): boolean {
    return this.layer.needsBefore?.(time) ?? false;
  }

  get future(): Layer['future'] {
    const { layer } = this;
    return layer.future && ((index) => layer.future!(index));
  }

  get legend(): LegendRows | undefined {
    const { legend } = this.layer;
    return legend && Object.assign((index: number) => this.row(index, legend(index)), { view: legend.view });
  }

  /** All prices and dates until the next one are of this moment. */
  update(data: Update): void {
    const {
      bars,
      interval,
      symbol: { timezone },
    } = data;
    this.all.period.look(bars.at(-1), interval, timezone);
    this.data = data;
    this.match = matchBars(bars, this.symbol.bars, { interval, timezone });
    return this.layer.update?.(data);
  }

  /** Each bar is asked for once, however many rounds a layout takes. */
  price(index: number): number | null {
    let price = this.known.get(index);
    if (price === undefined) {
      const given = this.prices.price(index);
      price = Number.isFinite(given) ? given : null;
      this.known.set(index, price);
    }
    return price;
  }

  forget(): void {
    this.known.clear();
  }

  range(from: number, to: number): { min: number; max: number } | null {
    const factor = this.all.factorOf(this);
    if (factor === undefined) {
      return null;
    }
    let { min, max } = this.layer.range?.(from, to) ?? { min: NaN, max: NaN };
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      [min, max] = [Infinity, -Infinity];
    }
    for (let i = from; i <= to; i++) {
      const price = this.price(i);
      if (price === null) {
        continue;
      }
      min = Math.min(min, price);
      max = Math.max(max, price);
    }
    return { min: min * factor, max: max * factor };
  }

  draw(painter: Painter, frame: Frame): void {
    const factor = this.all.factorOf(this);
    if (factor === undefined) {
      return;
    }
    this.drawTag(painter, frame);
    return this.layer.draw(painterIn(painter, factor), frameIn(frame, factor));
  }

  /** Of the last bar of the chart, wherever the view is, as a price of the axis. Null: it has none. */
  tagAt(): { readonly value: number; readonly price: number } | null {
    const factor = this.all.factorOf(this);
    const quote = this.data && this.quoteAt(this.data.bars.length - 1);
    return this.prices.color && quote && factor !== undefined
      ? { value: quote.price * factor, price: quote.price }
      : null;
  }

  private drawTag(painter: Painter, frame: Frame): void {
    const tag = this.all.hasTags && this.tagAt();
    if (!tag) {
      return;
    }
    const text = this.all.percentOf(this, tag.value) ?? this.symbol.format(tag.price);
    const place = this.all.placeOf(this, tag.value, frame);
    const { background, text: color } = frame.theme;
    const wanted = frame.y(place);
    // As the tag, which stays inside of the pane, and is not there for a value outside of it.
    const y = Math.max(HALF, Math.min(frame.height - HALF, wanted));
    const name = this.all.nameFor(this);
    if (name && wanted >= 0 && wanted <= frame.height) {
      painter.text(frame.width - NAME_GAP, y, name, { color, align: 'right', background });
    }
    painter.axisLabel(place, text, this.symbol.live ? this.prices.color! : this.all.chart.staleColor);
  }

  private quoteAt(index: number): Quote | null {
    const { data, match, symbol } = this;
    return data && match && quoteAt(symbol.bars, match, this.price(index), index, index === data.bars.length - 1);
  }

  private row(index: number, own: LegendRow | null): LegendRow | null {
    const { data, symbol, all } = this;
    if (!data) {
      return own;
    }
    const factor = all.factorOf(this);
    const quote = this.quoteAt(index);
    const about = all.about(data);
    return otherRow({
      symbol,
      missing: all.missingOf(this),
      name: symbol.name,
      color: this.prices.color ?? 'currentColor',
      own,
      quote,
      percent: quote && factor !== undefined ? all.percentOf(this, quote.price * factor) : null,
      without: factor === undefined ? this.whyWithout(data) : null,
      wanted: all.wanted,
      currency: data.symbol.currency,
      language: about.language,
      dateOf: (time) => barText(time, about),
    });
  }

  private whyWithout({ bars }: Update): OtherFacts['without'] {
    const { since } = this.all;
    const source = this.match!.at(bars.findIndex(({ time }) => time === since));
    return source ? (source.ended ? 'ended' : 'other') : 'begun later';
  }

  hit(at: PointerAt, frame: Frame): ReturnType<NonNullable<Layer['hit']>> {
    const factor = this.all.factorOf(this);
    if (factor === undefined) {
      return null;
    }
    const turn = (at: PointerAt) => Object.freeze({ ...at, value: at.value / (this.all.factorOf(this) ?? factor) });
    const given = this.layer.hit?.(turn(at), frameIn(frame, factor)) ?? null;
    return [given].flat().flatMap((hit) => (hit ? hitIn(hit, turn) : []));
  }
}

type OwnChart = Pick<OthersChart, 'main' | 'language' | 'staleColor' | 'changed' | 'fitPrices'>;

interface Placed {
  readonly guarded: Layer;
  readonly own: OtherLayer;
}

const placedIn = ({ layers }: LayersByPane[number]): Placed[] =>
  layers.flatMap((guarded) => (guarded.other instanceof OtherLayer ? { guarded, own: guarded.other } : []));

/** The layers of a chart that stand in the prices of other symbols, and what they do to its scale. */
export class OtherLayers {
  readonly period: PeriodEnd;
  since = Infinity; // time of the bar where the percentages begin, or of the first visible one if there are none
  readonly chart: OwnChart;
  private first = Infinity; // time of the first visible bar
  private relative: RelativeTexts | null = null; // what the axis of the main pane writes
  private all: readonly OtherLayer[] = [];
  private main: readonly OtherLayer[] = []; // in the main pane
  private fitted: readonly OtherLayer[] = []; // those that a scale by hand can know of
  private scaled: { chosen: ChosenScale; scale: ChosenScale } | null = null; // of `main`
  private factors: ReadonlyMap<object, number> = new Map();
  private places: { readonly frame: Frame | null; readonly moved: ReadonlyMap<OtherLayer, number> } = {
    frame: null,
    moved: new Map(),
  };

  constructor(chart: OwnChart) {
    this.chart = chart;
    this.period = new PeriodEnd(() => {
      for (const owner of new Set(this.all.map(({ owner }) => owner))) {
        chart.changed(owner);
      }
    });
  }

  /** `layer.other` is read here, and never again. */
  wrap(layer: Layer, prices: OtherPrices, owner: LayerOwner): Layer {
    const { symbol } = prices;
    if (!(symbol instanceof LoadedSymbol) || symbol.owner !== owner) {
      throw new TypeError('other.symbol has to come from loadSymbol');
    }
    return new OtherLayer(layer, prices, symbol, owner, this);
  }

  /** What a price of the layer is multiplied with. Undefined: nobody can say where it stands. */
  factorOf(layer: OtherLayer): number | undefined {
    return this.main.includes(layer) ? this.factors.get(layer) : 1;
  }

  /** What the axis writes at its own price `price`. Null: that is no percentage. */
  percentOf(layer: OtherLayer, price: number): string | null {
    return (this.main.includes(layer) && this.relative?.tag(price)) || null;
  }

  missingOf(layer: OtherLayer): LoadedSymbol['missing'] {
    return this.main.includes(layer) ? layer.symbol.missingAt(this.first) : layer.symbol.missing;
  }

  /** Beside its tag. In a pane of its own the row says it. */
  nameFor(layer: OtherLayer): string {
    if (!this.main.includes(layer)) {
      return '';
    }
    const { info, name } = layer.symbol;
    const shown = info?.name ?? name;
    return shown.length > LONGEST_NAME ? `${shown.slice(0, LONGEST_NAME - 1)}…` : shown;
  }

  /** The value at which its tag stands: beside the tags of the others and of the last price, so that all can be read. */
  placeOf(layer: OtherLayer, value: number, frame: Frame): number {
    if (!this.main.includes(layer)) {
      return value;
    }
    if (this.places.frame !== frame) {
      this.places = { frame, moved: this.movedIn(frame) };
    }
    return this.places.moved.get(layer) ?? value;
  }

  private movedIn(frame: Frame): Map<OtherLayer, number> {
    const tags = this.main.flatMap((own) => {
      const tag = own.tagAt();
      return tag ? { own, y: frame.y(tag.value) } : [];
    });
    const last = { y: frame.y(frame.bars.at(-1)!.close), lines: this.relative ? 2 : 1 };
    const ys = tagsApart(
      tags.map(({ y }) => y),
      frame.height,
      last,
    );
    return new Map(tags.flatMap(({ own, y }, i) => (ys[i] === y ? [] : [[own, frame.value(ys[i]!)]])));
  }

  /** For dates in a row, which are written as those of the scale. */
  about({ interval, symbol }: Update): ScaleAbout {
    const main = this.chart.main();
    return {
      interval,
      timezone: main.timezone ?? symbol.timezone,
      language: this.chart.language(),
      config: main,
      chosen: {},
    };
  }

  /** The page can leave out the tag of the last price, and then it wants none of these. */
  get hasTags(): boolean {
    const { lastPrice } = this.chart.main();
    return lastPrice && lastPrice.label;
  }

  scale(chosen: ChosenScale, panes: LayersByPane): ChosenScale {
    const [placed = [], ...below] = panes.map(placedIn);
    const main = placed.map(({ own }) => own);
    this.all = [...main, ...below.flat().map(({ own }) => own)];
    for (const layer of this.all) {
      layer.forget();
    }
    if (!this.all.length) {
      this.period.stop();
    }
    const isSame = main.length === this.main.length && main.every((layer, i) => layer === this.main[i]);
    this.main = main;
    // During a drag the price under the pointer stays, so then a new one waits.
    if (main.every((layer) => this.fitted.includes(layer)) || this.chart.fitPrices()) {
      this.fitted = main;
    }
    // The same object as long as nothing changes: a frame compares it with the one before.
    if (!isSame || this.scaled?.chosen !== chosen) {
      this.scaled = { chosen, scale: this.scaleOf(chosen, placed) };
    }
    return this.scaled.scale;
  }

  /** What the main pane writes as soon as it can. */
  get wanted(): PriceLabels {
    return this.scaled?.scale.labels?.name ?? 'price';
  }

  get isInMain(): boolean {
    return this.main.length > 0;
  }

  private scaleOf(chosen: ChosenScale, placed: readonly Placed[]): ChosenScale {
    if (!placed.length) {
      return chosen;
    }
    const others = placed.map(({ guarded, own }): Other => {
      const { owner, symbol } = own;
      const reaches = () => symbol.reaches(this.first);
      return {
        key: own,
        get name() {
          return symbol.info?.name ?? symbol.name;
        },
        // The frame that is being drawn can still have a layer that was taken back meanwhile.
        price: (index) => (owner.has(guarded) ? owner.guard(() => own.price(index)) : null),
        get reaches() {
          return reaches();
        },
      };
    });
    const scale = scaleWith(chosen, others);
    const labels = scale.labels!;
    const count: typeof labels.count = (input) => {
      if (input.visible) {
        this.first = input.bars[input.visible.from]!.time;
      }
      const counted = labels.count(input);
      this.factors = counted.factors;
      this.since = counted.base?.time ?? this.first;
      return counted;
    };
    const axis: typeof labels.axis = (...given) => {
      const written = labels.axis(...given);
      this.relative = written.relative;
      return written;
    };
    return { ...scale, labels: Object.freeze({ ...labels, count, axis }) };
  }
}
