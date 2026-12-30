import { expect, type Page } from '@playwright/test';
import type { MenuButton, MenuButtonContent } from '../../src/controls/menu-button.ts';
import type { MenuItem } from '../../src/controls/menu.ts';
import type { ModuleChart } from '../../src/module-types.ts';
import { nextFrame, open } from './chart-setup.ts';

type Name = 'types' | 'scales';

declare global {
  interface Window {
    picked: string[];
    menus: Record<Name, MenuButton>;
    showMenu(name: Name, content: MenuButtonContent): void;
  }
}

export interface MenuSetup {
  width?: number;
  height?: number;
  light?: boolean;
  polish?: boolean;
  extra?: number; // the width of one more element in the row, in front of the two buttons
}

const type = (key: string, label: string, icon: string | undefined, on = false): MenuItem => ({
  key,
  label,
  icon,
  choice: { is: 'one', on },
});

const CANDLES = type('candles', 'Candles', 'M8 3v4M8 16v5M5 7h6v9H5zM17 3v6M17 17v4M14 9h6v8h-6z');
const BARS = type('bars', 'Bars', 'M8 4v16M4 8h4M8 16h4M17 3v14M13 14h4M17 6h4');
const LINE = type('line', 'Line', 'M3 17l6-7 5 4 7-9', true);
const DOTS = { ...type('acme/dots', 'Dots', undefined), off: 'Dots: error' };

export const TYPES = {
  name: 'Chart type',
  caption: 'Line',
  label: 'Chart type: Line',
  icon: LINE.icon,
  items: [CANDLES, BARS, LINE, DOTS],
};

/** Bars are chosen now. */
export const WITH_BARS = {
  ...{ name: 'Chart type', caption: 'Bars', label: 'Chart type: Bars', icon: BARS.icon },
  items: [CANDLES, { ...BARS, choice: LINE.choice }, { ...LINE, choice: BARS.choice }, DOTS],
};

export const scales = ({ logarithmic = false } = {}) => ({
  ...{
    name: 'Price scale',
    caption: 'Price',
    label: 'Price scale: Price',
    icon: 'M6 3v18M6 5h5M6 10h8M6 15h5M6 20h8',
    word: true,
  },
  items: [
    { key: 'log', label: 'Logarithmic', choice: { is: 'toggle', on: logarithmic } },
    { key: 'price', label: 'Price', choice: { is: 'one', on: true }, line: true },
    { key: 'percent', label: 'Percent', choice: { is: 'one', on: false } },
    { key: 'index', label: 'Index 100', choice: { is: 'one', on: false }, off: 'Not while comparing' },
  ] satisfies MenuItem[],
});

const POLISH = {
  types: { ...TYPES, name: 'Typ wykresu', caption: 'Linia', label: 'Typ wykresu: Linia' },
  scales: { ...scales(), name: 'Skala cen', caption: 'Cena', label: 'Skala cen: Cena' },
};

/** A chart in window.chart with the symbol search, the indicators, and two modules with a menu for a phone. */
export async function mountMenus(page: Page, { polish, ...setup }: MenuSetup = {}): Promise<void> {
  await open(page);
  await page.evaluate(
    ({ contents, polish, setup: { light, extra, ...size } }) => {
      const { harness } = window;
      const { sma, ema, rsi, macd } = harness;
      window.picked = [];
      window.menus = {} as typeof window.menus;
      window.showMenu = (name, content) => window.menus[name].show(content);
      const menu = (name: Name, width: number) => ({
        name,
        attach(chart: ModuleChart) {
          const made = harness.menuButton(
            { width, phone: true, pick: (key) => window.picked.push(key) },
            contents[name],
          );
          made.element.id = name;
          window.menus[name] = made;
          chart.addElement('top', made.element);
          return () => made.destroy();
        },
      });
      const wide = document.createElement('div');
      Object.assign(wide.style, { flex: 'none', width: `${extra}px`, height: '24px' });
      window.chart = harness.mount({
        ...{ ...size, bare: true, bars: 300 },
        chart: {
          timezone: 'Etc/UTC',
          modules: [
            harness.theme(light ? harness.light : harness.dark),
            harness.language(polish ? harness.pl : { locale: 'en-US' }),
            harness.symbolSearch({ search: async () => [] }),
            harness.indicators({ available: [sma, ema, rsi, macd] }),
            ...(extra ? [harness.study('wide', { element: wide })] : []),
            menu('types', 190),
            menu('scales', 266),
          ],
        },
      });
    },
    { contents: polish ? POLISH : { types: TYPES, scales: scales() }, polish, setup },
  );
  await expect(page.locator('[data-part=legend]')).toContainText(/\d/);
  await nextFrame(page);
}

export const showMenu = (page: Page, name: Name, content: MenuButtonContent) =>
  page.evaluate(({ name, content }) => window.showMenu(name, content), { name, content });

export const typeButton = (page: Page) => page.getByRole('button', { name: /^(Chart type|Typ wykresu)/ });
export const scaleButton = (page: Page) => page.getByRole('button', { name: /^(Price scale|Skala cen)/ });
export const menu = (page: Page) => page.getByRole('menu');
export const item = (page: Page, label: string) =>
  menu(page)
    .locator('[role^=menuitem]')
    .filter({ has: page.getByText(label, { exact: true }) });
export const picked = (page: Page) => page.evaluate(() => window.picked);

/** With the keyboard, so another list that is open stays. */
export async function openWith(page: Page, button: ReturnType<typeof typeButton>): Promise<void> {
  await button.focus();
  await page.keyboard.press('Enter');
}

/** How many observers of a size are at work. The button has one until it is destroyed. */
export const observers = (page: Page) =>
  page.evaluate(() => (window as unknown as { observers: Set<unknown> }).observers.size);

/** Before the page opens. */
export async function countObservers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const observers = new Set<ResizeObserver>();
    Object.assign(window, { observers });
    window.ResizeObserver = class extends ResizeObserver {
      override observe(target: Element) {
        observers.add(this);
        super.observe(target);
      }
      override disconnect() {
        observers.delete(this);
        super.disconnect();
      }
    };
  });
}
