import { menuInRow, type MenuButtonContent, type MenuOpener } from '../controls/menu-button.ts';
import type { MenuItem } from '../controls/menu.ts';
import { datePickerWidth, hasDatePicker, openDatePicker } from '../controls/date-picker.ts';
import type { ControlPlace } from '../controls/place.ts';
import type { Surface } from '../controls/surface.ts';
import type { SmallDialog } from '../controls/small-dialog.ts';
import { openValueForm } from '../controls/value-form.ts';
import type { MenuGroup, ModuleChart } from '../module-types.ts';
import { formatTime } from '../scale/time-labels.ts';
import { isDay } from '../time/periods.ts';
import type { PriceLabels } from '../types.ts';
import type { CurrentOptions, ScaleChoice } from './options.ts';

export interface ScaleInMenu {
  readonly available: CurrentOptions['available'];
  /** Has the marks in the list. */
  readonly chosen: Required<ScaleChoice>;
  /** Stands on the button. Another one than was chosen while a price near or below 0 is in view, or a day loads. */
  readonly shown: Pick<Required<ScaleChoice>, 'scale' | 'labels'>;
  readonly locale: string | undefined;
}

/** Nobody looks for a day before it. */
const FIRST_DAY = '1900-01-01';

const LABELS = ['percent', 'index'] as const;

/** What each item chooses. `day` asks for the day first. */
const CHOICES: Readonly<Record<string, ScaleChoice>> = {
  linear: { scale: 'linear' },
  logarithmic: { scale: 'logarithmic' },
  price: { labels: 'price' },
  percent: { labels: 'percent' },
  index: { labels: 'index' },
  first: { since: null },
};

/**
 * The button above the chart with the list of what can be chosen. The result shows it, in the language that the chart has
 * then, and takes the button away for null, or for a place that is `false`. It is open too while it asks for a day.
 */
export function createScaleMenu(
  chart: ModuleChart,
  set: (choice: ScaleChoice) => void,
): Surface & { show(scale: ScaleInMenu | null, place: ControlPlace | false): void } {
  const { text } = chart;
  let now: ScaleInMenu | null = null;
  let hasMenu = false;
  let timezone: string | undefined;
  // The picked day is one of the exchange.
  chart.main.addLayer({ update: ({ symbol }) => void (timezone = symbol.timezone), draw() {} });
  let form:
    | (SmallDialog & { readonly host: HTMLElement; readonly title: string; readonly locale: string | undefined })
    | undefined;

  const contentOf = ({ available, chosen, shown, locale }: ScaleInMenu): MenuButtonContent => {
    const one = (key: string, label: string, on: boolean, more?: Partial<MenuItem>): MenuItem => ({
      key,
      label,
      choice: { is: 'one', on },
      ...more,
    });
    const items: MenuItem[] = [];
    if (available.includes('logarithmic')) {
      const isLog = chosen.scale === 'logarithmic';
      items.push(one('linear', text('Linear'), !isLog), one('logarithmic', text('Logarithmic'), isLog));
    }
    const relative = LABELS.filter((each) => available.includes(each));
    if (relative.length) {
      // Next to another symbol the chart writes percent also for a trader who has chosen prices.
      const isOther = chosen.labels === 'price' && shown.labels !== 'price';
      const marked = isOther ? shown.labels : chosen.labels;
      items.push(
        one('price', text('Price'), marked === 'price', {
          heading: text('Shown as'),
          line: true,
          ...(isOther && { off: text('Not while comparing') }),
        }),
        ...relative.map((each) => one(each, each === 'index' ? text('Index 100') : text('Percent'), marked === each)),
      );
      const { since } = chosen;
      // A day that loads can be taken back, although the chart shows prices until it is there.
      if (marked !== 'price' || since) {
        const day = since
          ? text('From the start of {date}', { date: formatTime(Date.parse(since), '1D', 'UTC', locale) })
          : text('From the start of a day');
        items.push(one('first', text('From the first visible bar'), !since, { line: true }), one('day', day, !!since));
      }
    }
    const isLog = shown.scale === 'logarithmic';
    const plain = isLog ? text('Log') : available.includes('logarithmic') ? text('Linear') : text('Price');
    // What stands on the button, and what a screen reader says: it can leave out a sign, and next to `Index` there is no room for `Log`.
    const [caption, spoken] = (
      {
        price: [plain, plain],
        percent: isLog ? [text('Log %'), text('Logarithmic, percent')] : [text('%'), text('Percent')],
        index: [text('Index'), isLog ? text('Logarithmic, index') : text('Index')],
      } satisfies Record<PriceLabels, [string, string]>
    )[shown.labels];
    return {
      name: text('Price scale'),
      caption,
      items,
      label: text('Price scale: {scale}', { scale: spoken }),
      icon: 'M6 3v18M6 5h5M6 10h8M6 15h5M6 20h8',
      word: true,
    };
  };

  const askForDay = ({ host, place, focus }: MenuOpener) => {
    const title = text('From the start of a day');
    const {
      chosen: { since },
      locale,
    } = now!;
    const close = (hadFocus: boolean) => {
      form = undefined;
      if (hadFocus) {
        focus();
      }
    };
    const pickDay = () => {
      const today = Temporal.Now.plainDateISO(timezone).toString();
      const texts = { today: text('Today'), earlier: text('Earlier'), later: text('Later') };
      const content = { title, start: since, min: FIRST_DAY, max: today, today, locale, texts };
      return openDatePicker(host, place(datePickerWidth()), content, { pick: (since) => set({ since }), close });
    };
    const typeDay = () => {
      // The placeholder is for a browser without a date field.
      const attributes = { type: 'date', min: FIRST_DAY, placeholder: 'YYYY-MM-DD' };
      // Wider than the list: with a finger a whole date in Firefox needs it next to a longer word on the button.
      return openValueForm(
        host,
        place(290),
        { title, take: text('Set'), start: since ?? '', attributes },
        {
          take(day) {
            if (!isDay(day)) {
              return text('Not a date');
            }
            set({ since: day });
            return null;
          },
          close,
        },
      );
    };
    form = { ...(hasDatePicker() ? pickDay() : typeDay()), host, title, locale };
  };

  const menu = menuInRow(chart, {
    width: 250,
    phone: true,
    kind: 'word',
    pick: (key, opener) => (key === 'day' ? askForDay(opener) : set(CHOICES[key]!)),
    toggled: () => form?.close(),
  });
  // Two groups. Without the day, whose calendar belongs to the button.
  const inMenu = (kind: 'scale' | 'labels', title: string): MenuGroup | null =>
    now && hasMenu
      ? {
          about: 'view',
          title,
          items: contentOf(now)
            .items.filter(({ key }) => CHOICES[key]?.[kind])
            .map(({ key, label, choice, off }) => ({ key, label, choice, off, run: () => now && set(CHOICES[key]!) })),
        }
      : null;
  chart.addMenu({ items: ({ area }) => (area === 'price-axis' ? inMenu('scale', text('Price scale')) : null) });
  chart.addMenu({ items: ({ area }) => (area === 'price-axis' ? inMenu('labels', text('Shown as')) : null) });
  return {
    show(scale, place) {
      now = scale;
      hasMenu = place !== false;
      menu.show(scale && contentOf(scale), place);
      // After the button is gone: then the chart has the focus already. In another language its texts are the old ones.
      if (
        form &&
        (!form.host.isConnected || form.title !== text('From the start of a day') || form.locale !== scale?.locale)
      ) {
        form.close();
      }
    },
    get isOpen() {
      return menu.isOpen || form !== undefined;
    },
    open: (at) => menu.open(at),
    close() {
      menu.close();
      form?.close();
    },
  };
}
