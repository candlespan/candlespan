# Theme and language

Both are modules, and in `@candlespan/core`. Without them a chart is dark and English, and writes numbers
and dates as the browser does. For English numbers in every browser list
`language({ locale: 'en-GB' })`.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { language } from '@candlespan/core/i18n';
import { pl } from '@candlespan/core/i18n/pl';
import { dark, light, theme } from '@candlespan/core/theme';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const polish = language(pl);
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [theme(light), polish] });

  // Your own colors. This is one repaint: nothing is loaded, and `polish` stays as it is.
  chart.update({ modules: [theme({ ...dark, up: '#dc8518', down: '#8b83c9' }), polish] });
}
```

- A `Theme` has `background`, `grid`, `text`, `up`, `down`, `crosshair` and `fontFamily`, and `controls` for the buttons, fields and popups. `up` and `down` color the body and the wick of a candle, and its volume. They are blue and ochre, which most color-blind people can tell apart. For green and red take `theme({ ...dark, ...greenRed.dark })` or `theme({ ...light, ...greenRed.light })`, with `greenRed` from `@candlespan/core/theme`. Colors are CSS color strings, and a translucent `background` is mixed with black. `fontFamily` is as in CSS. A color or a font that a canvas cannot read, such as `var(--font)`, is an error of the module: `onError` gets `module-failed`, the legend says `theme: error`, and the chart keeps the look it has without this theme.
- A `Language` has a `locale` for numbers and dates, for example `de-CH`, and `texts`, which gives the translation of each English text. Both are optional. What has no translation stays English, so you can also change a single text: `language(pl, { texts: { 'Not live': 'Brak połączenia' } })`. Of several the last one with a text counts, and the `locale` is that of the first. `language` throws a `TypeError` for something that is not an object and for a field that looks like a typo, such as `text`, and a `RangeError` for a malformed `locale`.
- `Object.keys(pl.texts)` lists the texts of the library, and `LibraryText` is their type. Some packages have [texts of their own](#texts-of-several-packages). A key that nothing shows is no error at the chart, so [find it in a test](#a-language-of-your-own). The letters O, H, L and C before the prices cannot be translated. The texts of your own modules go into `texts` too, if the module writes them with `chart.text('...')`. Names of modules are not in the tables, but `texts` can have them for the legend: with `volume: 'Wolumen'` it says "Wolumen: błąd" when that module fails. Titles work the same way. One that could not be loaded and has no title is called `module`.
- What a request has failed with is shown as your datafeed says it, or translated if `texts` has it. The same goes for `no answer within 60 seconds`, which the library says. About data that breaks a rule the chart says only "The data could not be read". `onError` has the details, always in English.
- The parts that the chart puts into your element have a `lang` attribute: `en`, or the `locale` of a language with `texts`. It is empty if that language has no `locale`, because nobody knows then which language the texts are in.
- If the list has several themes or languages, the last one counts.
- List a theme directly. If its code is loaded later, the chart starts in the default look and changes when the code is there. For themes that are loaded later there is [`themes`](#several-themes). If your page has several languages, [load only the one of the trader](#load-only-the-language-of-the-trader). A theme is smaller than 1 kB, and Polish is about 7 kB, with the indicators 14 kB.

## Dark or light, as the system has it

The chart does not look at the setting of the system by itself. Your page does, and gives it the theme:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { dark, light, theme } from '@candlespan/core/theme';
import { volume } from '@candlespan/indicators/volume';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const others = [volume()]; // made once, so they stay as they are when the look changes
  const modules = () => [theme(system.matches ? dark : light), ...others];
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: modules() });
  // Remove this listener when you call `chart.destroy()`.
  system.addEventListener('change', () => chart.update({ modules: modules() }));
  return chart;
}
```

With a button of your own, let `modules` read what the trader has picked first, and call the same `update` after a press.

## Languages

|                     | Import                        | Name   |
| ------------------- | ----------------------------- | ------ |
| Chinese, simplified | `@candlespan/core/i18n/zh-CN` | `zhCN` |
| French              | `@candlespan/core/i18n/fr`    | `fr`   |
| German              | `@candlespan/core/i18n/de`    | `de`   |
| Italian             | `@candlespan/core/i18n/it`    | `it`   |
| Japanese            | `@candlespan/core/i18n/ja`    | `ja`   |
| Korean              | `@candlespan/core/i18n/ko`    | `ko`   |
| Polish              | `@candlespan/core/i18n/pl`    | `pl`   |
| Portuguese, Brazil  | `@candlespan/core/i18n/pt-BR` | `ptBR` |
| Russian             | `@candlespan/core/i18n/ru`    | `ru`   |
| Spanish             | `@candlespan/core/i18n/es`    | `es`   |
| Turkish             | `@candlespan/core/i18n/tr`    | `tr`   |

English needs no file. Each other language is a file of its own, and the chart loads none of them by itself.

`locale` decides about numbers and dates alone, so Portuguese for Portugal has its own: `language({ ...ptBR, locale: 'pt-PT' })`.

An AI model has written these texts, and apart from some of the Polish ones no native speaker has checked them yet. Have somebody read
them before your traders do. You can change any text in your page, and we are glad about corrections. Languages that are written from right to left are not supported yet.

### Load only the language of the trader

A plain `import { de } from '@candlespan/core/i18n/de'` loads German with your page, even if nobody picks it. That is fine for a page in one language. With several, use `import()`, and only the file of the picked one is loaded:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { language } from '@candlespan/core/i18n';
import { light, theme } from '@candlespan/core/theme';

// A file is loaded when its function is called, and not before.
const languages = {
  en: async () => language({ locale: 'en-GB' }),
  de: () => import('@candlespan/core/i18n/de').then(({ de }) => language(de)),
  // With the texts of another package.
  pl: () =>
    Promise.all([import('@candlespan/core/i18n/pl'), import('@candlespan/indicators/i18n/pl')]).then(
      ([core, indicators]) => language(core.pl, indicators.pl),
    ),
};
type Picked = keyof typeof languages;

// If the file cannot be loaded, the chart is in English.
const load = (picked: Picked) => languages[picked]().catch(() => languages.en());

export async function show(container: HTMLElement, datafeed: Datafeed, picked: Picked) {
  const look = theme(light);
  // Loaded before the chart is made, so nobody sees English first.
  const words = await load(picked);
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [look, words] });

  // For your list of languages.
  return async (next: Picked) => {
    picked = next;
    const words = await load(next);
    // Somebody may have picked another one in the meantime.
    if (picked === next) chart.update({ modules: [look, words] });
  };
}
```

- The chart waits for the file here, so the prices come a little later. If they matter more, put the function itself into the list: `modules: [look, languages.de]`. The chart is in English then until the file is there.
- The chart calls every function in `modules` when it starts. So list only the picked language, and not all that you support.

## Texts of several packages

The texts of the core and of the small packages are in `@candlespan/core/i18n/pl`, and so in every other language. Some packages have many, so they bring their own: a page without them does not load them. List what you use, in any order after the first:

```ts
import { language } from '@candlespan/core/i18n';
import { pl } from '@candlespan/core/i18n/pl';
import { pl as ofIndicators } from '@candlespan/indicators/i18n/pl';

export const polish = language(pl, ofIndicators);
```

| Package                  | Texts                            | Type of their keys |
| ------------------------ | -------------------------------- | ------------------ |
| `@candlespan/core`       | `@candlespan/core/i18n/pl`       | `LibraryText`      |
| `@candlespan/indicators` | `@candlespan/indicators/i18n/pl` | `IndicatorText`    |
| `@candlespan/scripts`    | `@candlespan/scripts/i18n/pl`    | `ScriptText`       |

What you forget stays English, and nothing breaks. With several languages [load these files later](#load-only-the-language-of-the-trader) too.
For a language of your own, write `Record<LibraryText | IndicatorText, string>`. `checkTexts` takes the Polish of the other packages in `own`: `checkTexts(texts, [ofIndicators, sma])`.

## A language of your own

`LibraryText` makes a typo a compile error, and an editor suggests the texts:

```ts
import { language } from '@candlespan/core/i18n';
import type { LibraryText } from '@candlespan/core/i18n/pl';

const texts = {
  'Not live': 'Není aktuální',
  'No data': 'Žádná data',
  'Acme Trend': 'Trend Acme', // of your own indicator
} satisfies Partial<Record<LibraryText | 'Acme Trend', string>>;

export const czech = language({ locale: 'cs', texts });
```

With many texts of your own, or with translations from a file, let a test of your page look for them.
`checkTexts(texts, own)` gives the keys that nothing shows:

```ts
import { checkTexts } from '@candlespan/core/i18n/pl';
import { sma } from '@candlespan/indicators';

export function wrongKeys(texts: Record<string, string>) {
  return checkTexts(texts, [sma, { sma: 'Not for your account' }, 'Sold out']); // [] when all are right
}
```

`own` is all that you have written yourself: your indicators, tools and modules, the `denied` of the chart, and single texts. It takes every text in them, so an `id` counts as known too.

## Several themes

`themes` gives a chart several looks. One is loaded when it is used for the first
time, and another one can take its place at any time:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { themes } from '@candlespan/core/theme';

const looks = themes({
  available: {
    night: () => import('@candlespan/core/theme/ledger').then(({ dark }) => dark),
    day: () => import('@candlespan/core/theme/ledger').then(({ light }) => light),
    paper: {
      background: '#fbf7ee',
      grid: '#eae3d3',
      text: '#2b2620',
      up: '#1f5f8b',
      down: '#a2542b',
      crosshair: '#7a7060',
      fontFamily: 'Georgia, serif',
      defaults: { candles: { hollow: false } },
    },
  },
  initial: 'night',
  background: '#101114',
});

export function show(container: HTMLElement, datafeed: Datafeed, picker: HTMLSelectElement) {
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [looks] });
  picker.addEventListener('change', () => {
    chart.modules.themes?.use(picker.value as 'night' | 'day' | 'paper').catch((error: Error) => {
      if (error.name !== 'AbortError') picker.value = chart.modules.themes?.now ?? 'night';
    });
  });
  // An element of your page with the colors of the chart, such as `var(--candlespan-popover)`.
  chart.applyTheme(picker);
}
```

- A swap is one repaint. No bars are loaded, and zoom, indicators and an open list stay. Until the new theme is there the old one stays.
- `use` resolves when the new look is there. If the theme cannot be loaded or painted, it rejects, `onError` gets a `module-error`, the look stays, and the next `use` tries again. The last pick counts: an earlier one that still loads rejects with an `AbortError`, also when the chart is destroyed.
- `now` is the name of the theme that is painted, and `null` until the first one is there.
- `background` is for the first theme: until it is there the chart is an empty area in this color, for at most half a second, and no longer than until there are prices or an error. Then it is Ledger on this background. Without `background` the chart begins with the default look.
- Give the same function to several charts, as with `looks` in this example, and the theme is loaded once for all of them.
- `defaults` of a theme can have `candles`, `grid` and `lastPrice`, as in the [options](options.md). What the page sets itself counts more, value by value. The layout is not part of a theme.
- The library does not remember the choice of a trader. Save it where your page keeps its own settings.
- `chart.applyTheme(element)` writes `--candlespan-background`, `-text`, `-up`, `-down` and the colors of `controls` to an element of your page, now and after each swap. It returns a function that takes them off again, and `chart.destroy()` does that too.

## Controls

Buttons, menus, fields and lists have their own part of the theme. All of it is
optional, and what you leave out follows from the other colors:

```ts
import { dark, theme } from '@candlespan/core/theme';

export const look = theme({ ...dark, controls: { popover: '#0a0a0a', ring: '#3b82f6', radius: 10 } });
```

| `controls`                     | Default                                                    |                                                                                                                                                                                                                                |
| ------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `popover`                      | the background, on a dark theme with 5 % of the text color | Background of a popup. A translucent one is painted on the background of the chart, so nothing shines through. For that there is `glass`.                                                                                      |
| `border`                       | the text color at 14 %                                     | Border of a popup.                                                                                                                                                                                                             |
| `input`                        | the text color at 22 %                                     | Border of a field or a button.                                                                                                                                                                                                 |
| `accent`                       | the text color at 10 %                                     | Behind what is hovered or chosen.                                                                                                                                                                                              |
| `accentForeground`             | the text color                                             | Text and icon of a button that is hovered or open.                                                                                                                                                                             |
| `primary`, `primaryForeground` | the text color, and the background                         | The main button, as in [a button of yours](custom-button.md), and what stands on it.                                                                                                                                           |
| `mutedForeground`              | 74 % of the text color, 26 % of the background             | Secondary text, also the numbers and times on the axes.                                                                                                                                                                        |
| `ring`                         | `crosshair`, see below                                     | Border of a control that has the focus. 40 % of it is around the control. The chart itself has a border in the color of `text` then. In `dark` and `light` a violet.                                                           |
| `destructive`                  | `down`, see below                                          | Border of a field with a wrong value, and the text that says why. In `dark` and `light` a red.                                                                                                                                 |
| `radius`                       | 16                                                         | Corners of a popup, in CSS pixels. Those of a field and of an item in a list are 5 less, so that they run along with it. A button is a capsule with 16 and more, and has square corners with 0.                                |
| `glass`                        | none                                                       | Lets the chart shine through popups, as in `{ opacity: 0.42, blur: 11 }`: how opaque they are, 0 to 1, and how far what is behind them is blurred, in CSS pixels. `dark` and `light` have it, and `glass: false` takes it off. |

A crosshair or a red that suits candles can be too faint for a control. Where
the contrast is below 3 for `ring` or 4.5 for `destructive`, their defaults are
mixed with the text color until it is not. A color that you give is never
changed.

Text on glass always has the color of `text`, and the chart behind it is darkened
on a dark theme, so that a bright candle takes no contrast away. The lower
`opacity`, the more depends on your colors, so check a popup over a whole
candle. Popups are solid for a user whose system asks for less transparency or
more contrast, and in a browser without `backdrop-filter`.

A user whose system asks for more contrast gets borders in the color of `ring`,
and what is around a control with the focus is as strong as its border.
The chart sets `color-scheme` from the background, so selected text and
scrollbars fit a dark theme too. On a touch screen all of it is larger.
