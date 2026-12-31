import { spokenText } from '../controls/spoken.ts';
import type { ContextItem, MenuGroup, MenuPlace, ModuleChart } from '../module-types.ts';
import type { MenuControls } from './place.ts';

// In a square of 24.
const COPY = 'M9 9h11v11H9zM15 9V4H4v11h5';
const NEWEST = 'M4 12h11M10.5 7l5 5-5 5M20 5v14';

/** What a chart can do without any other module. */
export function ownItems(chart: ModuleChart): (controls: MenuControls, place: MenuPlace) => readonly MenuGroup[] {
  const { text, main } = chart;
  const spoken = spokenText(null, { 'aria-live': 'polite' });
  chart.addElement('over', spoken);
  let locale: string | undefined;
  chart.watch(({ language }) => void ({ locale } = language));

  /** As on the axis, but a number that has signs between its thousands can be read by hardly any program. */
  const written = (price: number) => {
    const sign = new Intl.NumberFormat(locale, { useGrouping: true })
      .formatToParts(1e9)
      .find(({ type }) => type === 'group')?.value;
    return sign ? main.format(price).replaceAll(sign, '') : main.format(price);
  };
  const copy = (price: number, hasOwnFormat: () => boolean): ContextItem => ({
    key: 'copy-price',
    label: text('Copy price {price}', { price: main.format(price) }),
    icon: COPY,
    run() {
      spoken.textContent = '';
      navigator.clipboard
        // In what the page has written the same sign can be the decimal point.
        .writeText(hasOwnFormat() ? main.format(price) : written(price))
        .then(() => void (spoken.textContent = text('Copied')), chart.reportError);
    },
  });

  return (controls, { area, price }) => {
    const { viewState, hasPriceAxis, hasOwnFormat } = controls.chart;
    const isAuto = viewState.manualRange === null;
    const latest: ContextItem = {
      key: 'latest',
      label: text('Back to the newest bar'),
      icon: NEWEST,
      run: () => controls.toLatest(),
    };
    const auto: ContextItem = {
      key: 'auto-scale',
      label: text('Auto scale'),
      choice: { is: 'toggle', on: isAuto },
      // Turned off, the prices stay as they are now.
      run: () => (isAuto ? controls.scalePrice(1) : controls.resetPrice()),
    };
    return [
      // Without a safe connection a page cannot copy.
      { about: 'price', items: price === null || !navigator.clipboard ? [] : [copy(price, hasOwnFormat)] },
      {
        about: 'view',
        items: [
          ...(area === 'price-axis' || area === 'pane-axis' ? [] : [latest]),
          ...(price !== null && hasPriceAxis() ? [auto] : []),
        ],
      },
    ];
  };
}
