import type { Page } from '@playwright/test';
import type { AlertAnswer, AlertChange, AlertRow, AlertsApi } from '../../src/alerts.ts';
import type { AnyModule, Frame, Painter } from '../../src/module-types.ts';
import { nextFrame } from './chart-setup.ts';
import { ready } from './input-setup.ts';
import type { MountOptions } from './page.ts';

declare global {
  interface Window {
    /** The frame that was drawn last, from a layer beside that of the alerts. */
    probed: Frame;
    /** The server of a test: its list, and how it tells of another one. */
    server: {
      alerts: AlertRow[];
      tell(): void;
      save(change: AlertChange): AlertAnswer | Promise<AlertAnswer>;
      answer(): void;
    };
  }
}

/** Nothing else in the picture has this color. */
export const PINK = '#ff00ff';

/** A chart with a server whose list a test changes. Prices are around 100. */
export async function mountAlerts(
  page: Page,
  alerts: AlertRow[],
  mount: MountOptions = {},
  scale?: 'percent' | 'logarithm',
): Promise<void> {
  await ready(page, mount);
  await page.evaluate(
    ({ alerts, color, scale }) => {
      const told = new Set<() => void>();
      window.server = {
        alerts,
        tell: () => told.forEach((tell) => tell()),
        // As a plain server does it.
        save(change) {
          const others = window.server.alerts.filter(({ id }) => id !== change.id);
          const before = window.server.alerts.find(({ id }) => id === change.id);
          const next =
            change.kind === 'create'
              ? { id: change.id, ...change.value }
              : change.kind === 'change'
                ? { ...before!, ...change.value }
                : null;
          window.server.alerts = next ? [...others, next] : others;
        },
        answer() {},
      };
      const probe: AnyModule = {
        name: 'probe',
        attach: (chart) =>
          void chart.main.addLayer({ draw: (_: Painter, frame: Frame) => void (window.probed = frame) }),
      };
      const module = window.harness.alerts({
        color,
        source: {
          getAlerts: () => ({ alerts: window.server.alerts }),
          save: (change) => window.server.save(change),
          watch: (changed) => (told.add(changed), () => void told.delete(changed)),
        },
      });
      const { contextMenu, logScale, percentScale } = window.harness;
      const scales: AnyModule[] = scale === 'percent' ? [percentScale()] : scale ? [logScale()] : [];
      window.chart.chart.update({ modules: [...scales, module as AnyModule, contextMenu(), probe] });
    },
    { alerts, color: PINK, scale },
  );
  await nextFrame(page);
}

export async function api<Result, Given = undefined>(
  page: Page,
  call: (alerts: AlertsApi, given: Given) => Result,
  given?: Given,
): Promise<Awaited<Result>> {
  const result = await page.evaluate(`(${call})(window.chart.chart.modules.alerts, ${JSON.stringify(given)})`);
  // Only what has been drawn can be pressed.
  await nextFrame(page);
  return result as Awaited<Result>;
}

/** Another list of the server. */
export async function serve(page: Page, alerts: AlertRow[]): Promise<void> {
  await page.evaluate((alerts) => {
    window.server.alerts = alerts;
    window.server.tell();
  }, alerts);
  await nextFrame(page);
}

/** The height of a price in the plot, and how wide that is. */
export async function heightOf(page: Page, price: number): Promise<{ y: number; width: number; height: number }> {
  await nextFrame(page);
  return page.evaluate(
    (price) => ({ y: window.probed.y(price), width: window.probed.width, height: window.probed.height }),
    price,
  );
}

/** A price on a cent that stands at this height now. */
export const priceAt = (page: Page, y: number) =>
  page.evaluate((y) => Math.round(window.probed.value(y) * 100) / 100, y);

/** How many pixels of the line at this price are pink, on its left third where no label is. */
export async function lineAt(page: Page, price: number): Promise<number> {
  const { y, width } = await heightOf(page, price);
  if (!Number.isFinite(y)) {
    return 0;
  }
  return page.evaluate(
    ({ y, width }) => {
      const [x, length, dpr] = [150, Math.round(width / 3) - 150, devicePixelRatio];
      const { data } = window.chart
        .canvas('base')
        .getContext('2d')!
        .getImageData(x * dpr, (Math.round(y) - 2) * dpr, length * dpr, 4 * dpr);
      let found = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i]! > 200 && data[i + 1]! < 60 && data[i + 2]! > 200) {
          found++;
        }
      }
      return found;
    },
    { y, width },
  );
}
