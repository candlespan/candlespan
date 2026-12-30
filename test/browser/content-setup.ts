import { expect, type Page } from '@playwright/test';
import type { CustomDialogApi } from '../../src/custom-dialog.ts';
import type { CustomPanelApi, CustomPanelOptions } from '../../src/custom-panel.ts';
import { expectCandles, nextFrame, open } from './chart-setup.ts';

type Kind = 'panel' | 'dialog';

declare global {
  interface Window {
    /** What the content of `news` and of `deposit` has gone through. */
    told: string[];
    /** Of the newest content. */
    current: { signal: AbortSignal; close(): void; element: HTMLElement };
    fails: boolean;
    /** What `beforeClose` answers. Undefined: the page has none. */
    answers?: (boolean | Promise<boolean>)[];
    apis: { news: CustomPanelApi; other: CustomPanelApi; deposit: CustomDialogApi; second: CustomDialogApi };
  }
}

interface Setup {
  width?: number;
  height?: number;
  asks?: boolean;
  polish?: boolean;
  // Only what can go from the test to the page.
  panel?: Pick<CustomPanelOptions, 'width' | 'keep' | 'open'>;
  dialog?: { button: false };
}

/** A chart in window.chart with a panel `news`, a dialog `deposit` and another one of each. Their contents have two fields. */
export async function mountContent(page: Page, setup: Setup = {}): Promise<void> {
  await open(page);
  await page.evaluate(({ width = 900, height = 500, asks, polish, panel, dialog }) => {
    const { customDialog, customPanel, language, mount, pl } = window.harness;
    Object.assign(window, { told: [], fails: false, answers: asks ? [] : undefined });
    const contentOf =
      (name: string): CustomPanelOptions['content'] =>
      (element, chart) => {
        window.told.push(`${name} made`);
        window.current = { signal: chart.signal, close: chart.close, element };
        chart.onCleanup(() => window.told.push(`${name} first cleanup`));
        const symbol = element.appendChild(document.createElement('output'));
        chart.watch((state) => (symbol.textContent = state.symbol));
        if (window.fails) throw new Error('no news');
        for (const field of ['one', 'two']) {
          element.append(
            Object.assign(document.createElement('input'), { id: `${name}-${field}`, ariaLabel: `${name} ${field}` }),
          );
        }
        return () => window.told.push(`${name} cleaned`);
      };
    const onOpenChange = (name: string) => (open: boolean) =>
      void window.told.push(`${name} ${open ? 'open' : 'closed'}`);
    const beforeClose = () => {
      window.told.push('asked');
      return window.answers!.shift() ?? true;
    };
    window.chart = mount({
      ...{ width, height },
      chart: {
        modules: [
          ...(polish ? [language(pl)] : []),
          customPanel({
            name: 'news',
            title: 'News',
            content: contentOf('news'),
            onOpenChange: onOpenChange('news'),
            ...panel,
          }),
          customPanel({ name: 'other', title: 'Other', content: contentOf('other') }),
          customDialog({
            ...{
              name: 'deposit',
              title: 'Deposit',
              content: contentOf('deposit'),
              onOpenChange: onOpenChange('deposit'),
            },
            ...(asks && { beforeClose }),
            ...dialog,
          }),
          customDialog({ name: 'second', title: 'Second', content: contentOf('second') }),
        ],
      },
    });
    window.apis = window.chart.chart.modules as unknown as Window['apis'];
  }, setup);
  await expectCandles(page);
  await nextFrame(page);
}

export const told = (page: Page) => page.evaluate(() => window.told.splice(0));
export const opener = (page: Page, name: string) => page.locator('button[aria-expanded]').filter({ hasText: name });
export const frame = (page: Page, kind: Kind) => page.locator(`[data-part=${kind}]`).filter({ visible: true });
export const cross = (page: Page, kind: Kind) => frame(page, kind).getByRole('button', { name: /^(Close|Zamknij)$/ });
export const root = (page: Page) => page.locator('[role=group]').first();
export const isOpen = (page: Page, name: keyof Window['apis']) =>
  page.evaluate((name) => window.apis[name].isOpen, name);

export async function expectClosed(page: Page, kind: Kind): Promise<void> {
  await expect(frame(page, kind)).toHaveCount(0);
}
