// The interval menu and the settings of the chart.
import { createChart, type Datafeed, type Interval, type SavedChart, type SettingName } from '../../src/index.ts';
import { chartSettings } from '../../src/menus/chart-settings.ts';
import { intervalMenu } from '../../src/menus/interval-menu.ts';

declare const datafeed: Datafeed;
declare const box: HTMLElement;

const chart = createChart(box, {
  symbol: 'A',
  interval: '1D',
  datafeed,
  modules: [chartSettings(), intervalMenu({ available: ['1m', '1h'], favorites: ['1h'], place: box })],
});
// @ts-expect-error it may have failed
chart.modules.chartSettings.set({});
const { chartSettings: look, intervalMenu: menu } = await chart.ready();
look.set({ grid: false, upOnDark: undefined });
look.now.upOnDark satisfies string;
look.from.timezone satisfies 'page' | 'layout' | 'person';
look.watch(() => {})();
// @ts-expect-error a typo
look.set({ grids: true });
// @ts-expect-error a text for a switch
look.set({ grid: 'no' });
// @ts-expect-error the page says what it wants with `chart.update`
look.update({ grid: false });
look.open();
look.isOpen satisfies boolean;
chart.closeTop() satisfies boolean;
chartSettings({ place: box, controls: false });
// @ts-expect-error no place for a form
chartSettings({ place: 'end' });

menu.set({ favorites: [...menu.now.favorites, { key: '1D' }] });
menu.set({ favorites: undefined });
menu.update({ favorites: [{ key: '1h' }] });
menu.update({ favorites: ['1h'], available: undefined, place: 'top' });
// @ts-expect-error a typo
menu.update({ plce: 'top' });
// @ts-expect-error no interval
menu.set({ favorites: [{ key: '1x' }] });
// @ts-expect-error no interval
intervalMenu({ favorites: ['hour'] });
intervalMenu({
  denied: { '1s': 'Not for your account', '5s': undefined },
  onDenied: (interval) => void (interval satisfies Interval),
});
menu.update({ denied: {}, onDenied: undefined });
// @ts-expect-error no interval
intervalMenu({ denied: { second: 'Not for your account' } });
// @ts-expect-error the reason is a text
intervalMenu({ denied: { '1s': true } });
// @ts-expect-error a typo
intervalMenu({ favourites: ['1h'] });

type Settings = ReturnType<typeof chartSettings>;
export const name: SettingName<Settings> = 'chartSettings.timezone';
export const saved: SavedChart<Settings> = { person: { chartSettings: { legend: false } } };
export const favorite: SettingName<ReturnType<typeof intervalMenu>> = 'intervalMenu.favorites';
