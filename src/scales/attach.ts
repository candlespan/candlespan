import type { Surface } from '../controls/surface.ts';
import type { ChartModule } from '../module-types.ts';
import { index100 } from '../scale/index-100.ts';
import { percent } from '../scale/percent.ts';
import { tellInOrder } from '../tell-page.ts';
import { logarithm } from './logarithm.ts';
import { createScaleMenu, type ScaleInMenu } from './menu.ts';
import {
  changesOf,
  normal,
  readChoice,
  startingChoice,
  withOptions,
  type PriceScaleLiveOptions,
  type PriceScaleOptions,
  type ScaleChoice,
} from './options.ts';

/** `open()` shows the list of what can be chosen. */
export interface PriceScaleApi extends Surface {
  /** What was chosen. `chart.state.scale` and `chart.state.priceLabels` have what is shown. */
  readonly now: Required<ScaleChoice>;
  /** What is missing stays as it is. */
  use(choice: ScaleChoice): void;
  /** What is missing stays as it is, `undefined` puts an option back to its default. */
  update(options: PriceScaleLiveOptions): void;
}

/** What a trader can set in it. */
export interface PriceScaleSettings {
  now: ScaleChoice;
}

/**
 * Lets a trader put the prices on a logarithm, where the same percentage has the same height, and see them in percent or as an index.
 * Throws for a wrong option.
 */
export function priceScale(
  options: PriceScaleOptions = {},
): ChartModule<'priceScale', PriceScaleApi, PriceScaleSettings> {
  const first = withOptions({}, options);
  const { choice: start, flaws } = startingChoice(first.available, options.initial);
  return {
    name: 'priceScale',
    title: 'Price scale',
    settings: { now: { default: start, read: readChoice } },
    attach(chart) {
      const { settings } = chart;
      let current = first;
      const wanted = () => normal(settings.now.now, current.available);
      const isSame = (a: ScaleChoice, b: ScaleChoice) => JSON.stringify(a) === JSON.stringify(b);
      let choice = wanted();
      let told = choice;
      let shown: ScaleInMenu['shown'] = choice; // only for the button, it never becomes the choice
      let locale: string | undefined;

      // Never null, which would give a trader who wants a linear scale the logarithm of another module.
      const show = () => {
        const { scale, labels, since } = choice;
        chart.setScale({
          ...(scale === 'logarithmic' && { logarithm }),
          ...(labels !== 'price' && { labels: labels === 'index' ? index100 : percent }),
          ...(since && { since }),
        });
      };
      const list = createScaleMenu(chart, (choice) => api.use(choice));
      const showButton = () => {
        const { available, controls, place } = current;
        list.show(
          available.length && !settings.fixed.includes('now') ? { available, chosen: choice, shown, locale } : null,
          controls && place,
        );
      };

      const tell = tellInOrder(
        (choice: Required<ScaleChoice>) => current.onChange?.(choice),
        chart.reportError,
        'the scale',
      );
      const follow = () => {
        if (!isSame(choice, wanted())) {
          choice = wanted();
          show();
        }
        showButton();
        // The page may have picked another one meanwhile. Then this is called again.
        if (isSame(choice, told) || !isSame(choice, wanted())) {
          return;
        }
        told = choice;
        tell({ ...choice });
      };

      if (settings.from.now === 'page') {
        flaws.forEach(chart.reportError);
      }
      show();
      settings.watch(follow);
      chart.watch(({ scale, priceLabels, language }) => {
        shown = { scale, labels: priceLabels };
        locale = language.locale;
        showButton();
      });

      const api: PriceScaleApi = {
        get isOpen() {
          return list.isOpen;
        },
        open: (at) => list.open(at),
        close: () => list.close(),
        get now() {
          return { ...choice };
        },
        use(changes) {
          const next = changesOf(changes, current.available);
          // Over the choice as it is stored: a newer version may have more fields in it.
          if (Object.keys(next).length) {
            settings.set({ now: { ...settings.now.now, ...next } });
          }
        },
        update(changes) {
          current = withOptions(current, changes);
          follow();
        },
      };
      return { api, cleanup: () => list.show(null, false) };
    },
  };
}
