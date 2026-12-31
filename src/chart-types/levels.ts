import type { MenuOpener } from '../controls/menu-button.ts';
import { readPrice, typedPrice } from '../controls/price-text.ts';
import type { SmallDialog } from '../controls/small-dialog.ts';
import { openValueForm } from '../controls/value-form.ts';
import type { Layer, ModuleChart } from '../module-types.ts';
import { decimalsOf, writtenDecimals } from '../scale/price-labels.ts';
import type { ChartState } from '../types.ts';
import type { ChartTypeDefinition } from './define.ts';
import { levelLayer, readLevel, type ChangedPrices, type TypeLevel } from './level.ts';
import type { TypeChoice } from './options.ts';

type Data = Parameters<NonNullable<Layer['update']>>[0];

/** The prices of the types with `level` on one chart, and the form that asks for one. `use` takes what was typed. */
export class Levels {
  private readonly chart: ModuleChart;
  private readonly use: (id: string, price: number) => void;
  private readonly changed: ChangedPrices = {};
  private state: ChartState | undefined;
  private data: Data | undefined;
  private isWatching = false;
  private now: TypeLevel | undefined;
  private given: TypeLevel | undefined; // in this chart, before it had bars
  private opener: MenuOpener | undefined; // of the button above the chart
  private form: { readonly dialog: SmallDialog; readonly about: string } | undefined;

  constructor(chart: ModuleChart, use: (id: string, price: number) => void) {
    this.chart = chart;
    this.use = use;
  }

  /** The price of what was chosen. The same object as long as it is the same price. */
  read(type: ChartTypeDefinition, { id, level }: TypeChoice): TypeLevel | undefined {
    if (!type.level || id !== type.id || level === undefined) {
      return (this.now = undefined);
    }
    try {
      const next = readLevel(level);
      if (JSON.stringify(next) !== JSON.stringify(this.now)) {
        this.now = next;
      }
    } catch {
      this.now = undefined; // broken, or of a newer version: its row asks for another one
    }
    return this.now;
  }

  /** For the symbol that the chart has now. */
  make(price: number): TypeLevel {
    const { state, shown: data } = this;
    const bar = data?.bars.at(-1);
    const level = { symbol: state!.symbol, price };
    if (bar && data) {
      return { ...level, lastBar: { time: bar.time, interval: data.interval, open: bar.open } };
    }
    return (this.given = level);
  }

  layer(type: ChartTypeDefinition, isMenu: boolean): ChartTypeDefinition {
    if (!type.level) {
      return type;
    }
    this.watch();
    const { chart, changed } = this;
    const open = (button: HTMLElement) => {
      if (this.opener) {
        this.ask(type, {
          ...this.opener,
          focus: () => (button.isConnected ? button.focus({ preventScroll: true }) : chart.focus()),
        });
      }
    };
    const around = {
      level: () => this.now,
      changed,
      isNew: (level: TypeLevel) => JSON.stringify(level) === JSON.stringify(this.given),
      text: chart.text,
      symbol: () => this.state!.symbol,
      format: (price: number) => chart.main.format(price),
      open: isMenu ? open : undefined,
    };
    return { ...type, layer: (settings) => levelLayer(type, settings, around) };
  }

  /** The form for a price of `type`. False: there are no bars that it could be a price of. */
  ask(type: ChartTypeDefinition, at: MenuOpener): boolean {
    const {
      shown: data,
      now,
      state,
      chart: { text },
    } = this;
    const last = data?.bars.at(-1)?.close;
    if (!data || last === undefined || !state) {
      return false;
    }
    const { symbol } = data;
    const { locale } = state.language;
    const price = now?.symbol === state.symbol ? now.price : last;
    const dialog = openValueForm(
      at.host,
      at.place(246),
      {
        title: text('{type} at', { type: text(type.name) }),
        take: text('Set'),
        hint: text('A price of {symbol}, for example your entry', { symbol: symbol.name }),
        start: typedPrice(price, Math.max(decimalsOf(symbol.tickSize), writtenDecimals(price)), locale),
        // The keys for numbers have no minus on an iPhone.
        attributes: { type: 'text', inputmode: last > 0 ? 'decimal' : 'text', autocomplete: 'off' },
      },
      {
        take: (typed) => {
          const read = readPrice(typed, locale);
          if ('reason' in read) {
            return text(read.reason.text, read.reason.values);
          }
          this.use(type.id, read.price);
          return null;
        },
        close: (hadFocus) => {
          this.form = undefined;
          if (hadFocus) {
            at.focus();
          }
        },
      },
    );
    this.form = { dialog, about: this.about(type) };
    return true;
  }

  /** After every change of the state, the types or their button. A price for one symbol must not be set for the next one. */
  follow(state: ChartState, available: readonly ChartTypeDefinition[], opener: MenuOpener | undefined): void {
    Object.assign(this, { state, opener });
    const types = available.filter(({ level }) => level);
    if (types.length) {
      this.watch();
    }
    const { form } = this;
    if (form && !(opener && types.some((type) => this.about(type) === form.about))) {
      form.dialog.close();
    }
  }

  /** Nothing while the next symbol loads: the bars are still those of the one before. */
  private get shown(): Data | undefined {
    return this.data?.symbol.id === this.state?.info?.id ? this.data : undefined;
  }

  private about({ id }: ChartTypeDefinition): string {
    return JSON.stringify([id, this.state!.symbol, this.state!.language.locale, this.chart.text('Set')]);
  }

  private watch(): void {
    if (this.isWatching) {
      return;
    }
    this.isWatching = true;
    this.chart.main.addLayer({ update: (data) => void (this.data = data), draw() {} });
  }
}
