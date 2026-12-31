import { legendRows } from './legend-rows.ts';
import type { Changes, ChartModule, Frame, Layer, Painter, Pane, SettingsApi } from './module-types.ts';
import { settingsApi } from './settings-api.ts';
import { changesOf, checkField } from './settings-check.ts';
import type { Bar, Theme } from './types.ts';

export type { ChartModule, SettingsApi } from './module-types.ts';

export interface VolumeSettings {
  /** 'own': below the prices, with an axis from 0. 'main': behind the candles, without an axis. Default 'own'. */
  pane: 'own' | 'main';
  /** 'neutral' is the text color of the theme, 'direction' its up and down colors. Default 'neutral'. */
  color: 'neutral' | 'direction';
  /** Only behind the candles: of the tallest visible column, as a share of the pane, 0.01 to 1. Default 0.2. */
  height: number;
  /** Of the columns, 0 to 1, on top of the one of the theme colors. Default 0.5. */
  opacity: number;
  /** Whether the legend has a row with the volume. Default `true`. */
  legend: boolean;
}

export type VolumeOptions = Changes<VolumeSettings>;

const TABLE = {
  pane: {
    type: 'choice',
    label: 'Place',
    options: ['own', 'main'],
    labels: { own: 'Own pane', main: 'Behind the candles' },
    default: 'own',
  },
  color: {
    type: 'choice',
    label: 'Color',
    options: ['neutral', 'direction'],
    labels: { neutral: 'Neutral', direction: 'As the candles' },
    default: 'neutral',
  },
  height: { type: 'percent', label: 'Height', default: 0.2, min: 0.01, max: 1 },
  opacity: { type: 'percent', label: 'Opacity', default: 0.5, min: 0, max: 1 },
  legend: { type: 'switch', label: 'Values in the legend', default: true },
} as const satisfies ChartModule<'volume', never, VolumeSettings>['settings'];

/** Undefined for a bar without a volume, and for one that no market can have. */
function volumeOf({ volume }: Bar): number | undefined {
  return Number.isFinite(volume) && volume! >= 0 ? volume : undefined;
}

function largestOf(bars: readonly Bar[], from: number, to: number): number {
  let largest = 0;
  for (let i = from; i <= to; i++) {
    largest = Math.max(largest, volumeOf(bars[i]!) ?? 0);
  }
  return largest;
}

/** Columns with the traded volume, in a pane of their own or behind the candles. Throws for a wrong option. */
export function volume(
  options: VolumeOptions = {},
): ChartModule<'volume', SettingsApi<VolumeSettings>, VolumeSettings> {
  // At once, and not in the chart: whoever has made the mistake calls this.
  const wanted = changesOf('volume', TABLE, options);
  for (const [key, value] of wanted) {
    if (value !== undefined) {
      checkField('volume', key, TABLE[key as keyof VolumeSettings], value);
    }
  }
  return {
    name: 'volume',
    settings: TABLE,
    attach(chart) {
      const { main, addPane, watch, redraw, settings, text } = chart;
      settings.setDefaults(Object.fromEntries(wanted));
      let loaded: readonly Bar[] = [];
      let hasVolume = true; // of the symbol, in any bar. Until the first bars the pane is there, so the prices do not jump.
      let legendTheme: Theme;
      let format: Intl.NumberFormat;
      let pane: Pane | null = null;
      watch((state) => {
        legendTheme = state.theme;
        // Here and not in every frame: making one is slow.
        format = new Intl.NumberFormat(state.language.locale, { notation: 'compact' });
      });

      const colorOf = ({ open, close }: Bar, theme: Theme) => {
        if (settings.now.color === 'neutral') {
          return theme.text;
        }
        return close >= open ? theme.up : theme.down;
      };

      /** `top` is where a column of this volume ends, `bottom` where all of them stand. */
      const drawColumns = (painter: Painter, frame: Frame, bottom: number, top: (amount: number) => number) => {
        const { bars, from, to, barWidth, bodyWidth, theme, x } = frame;
        // Bars narrower than a column share one, or the translucent columns would lie on each other. The largest counts.
        const leftOf = (i: number) =>
          barWidth < bodyWidth ? Math.floor(x(i) / bodyWidth) * bodyWidth : x(i) - bodyWidth / 2;
        for (let i = from, next = from; i <= to; i = next) {
          const left = leftOf(i);
          let bar = bars[i]!;
          for (next = i + 1; next <= to && leftOf(next) === left; next++) {
            if ((volumeOf(bars[next]!) ?? 0) > (volumeOf(bar) ?? 0)) {
              bar = bars[next]!;
            }
          }
          const amount = volumeOf(bar);
          if (!amount) {
            continue;
          }
          // The painter draws at least one pixel, so that a traded bar next to a spike does not look untraded.
          const y = top(amount);
          painter.rect(left, y, bodyWidth, bottom - y, colorOf(bar, theme), settings.now.opacity);
        }
      };

      const row = (index: number) => {
        if (!settings.now.legend || !hasVolume) {
          return null;
        }
        const bar = loaded[index]!;
        const value = volumeOf(bar);
        const values = value === undefined ? [] : [{ text: format.format(value), color: colorOf(bar, legendTheme) }];
        return { label: text('Volume'), values };
      };

      const inPane: Layer = {
        range: (from, to) => {
          const max = largestOf(loaded, from, to);
          return max ? { min: 0, max } : null;
        },
        draw: (painter, frame) => drawColumns(painter, frame, frame.y(0), frame.y),
        legend: legendRows(row),
      };

      /** A symbol without volume has no pane: it would be empty, and take room from the prices. */
      const arrange = () => {
        const wanted = settings.now.pane === 'own' && hasVolume;
        if (wanted && !pane) {
          pane = addPane({ range: { min: 0 }, format: (value) => format.format(value) });
          pane.addLayer(inPane);
        } else if (!wanted && pane) {
          pane.remove();
          pane = null;
        }
      };

      // In the main pane in any case: it hears of the bars also while there is no other pane.
      main.addLayer({
        order: 'below',
        update(data) {
          loaded = data.bars;
          hasVolume = loaded.some((bar) => volumeOf(bar)! > 0);
          arrange();
        },
        draw(painter, frame) {
          const { bars, from, to, height } = frame;
          const { height: share, pane: where } = settings.now;
          const largest = where === 'main' && largestOf(bars, from, to);
          if (largest) {
            drawColumns(painter, frame, height, (amount) => height - (amount / largest) * share * height);
          }
        },
        legend: legendRows((index) => (settings.now.pane === 'main' ? row(index) : null)),
      });
      settings.watch(() => {
        arrange();
        redraw();
      });
      return { api: settingsApi(chart) };
    },
  };
}
