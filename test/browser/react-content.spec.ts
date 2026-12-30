// A component of the page in a panel or a dialog of the chart.
import { expect } from '@playwright/test';
import type { ReactNode } from 'react';
import { nextFrame } from './chart-setup.ts';
import { expectLive, onEachReact, open, test } from './react-setup.ts';
import { button, testContent } from './wrapper-content.ts';

onEachReact((version) => {
  testContent((page) => open(page, version), { logsCaught: true });

  test('a component that loads later hides nothing of the page', async ({ page }) => {
    await open(page, version);
    await page.evaluate(() => {
      const { harness, react } = window;
      const { createElement, lazy, Suspense, useMemo } = react;
      const Late = lazy(
        () =>
          new Promise<{ default: () => ReactNode }>((resolve) => {
            window.rename = (name) => resolve({ default: () => createElement('input', { 'aria-label': name }) });
          }),
      );
      function Page({ children }: { children?: ReactNode }) {
        const [content, portal] = react.useChartContent(() => createElement(Late));
        Object.assign(window, { content });
        return createElement(react.Fragment, null, children, portal);
      }
      const useProps = <P extends object>(props: P) => {
        const { content } = window as unknown as { content: Parameters<typeof harness.customDialog>[0]['content'] };
        return {
          ...props,
          modules: useMemo(
            () => [...react.look(), harness.customDialog({ name: 'deposit', title: 'Deposit', content })],
            [content],
          ),
        };
      };
      const wrap = (tree: ReactNode) =>
        createElement(Suspense, { fallback: 'loading' }, createElement(Page, null, tree));
      window.app = react.mount({}, { wrap, useProps: useProps as never });
    });
    await expectLive(page);
    await button(page, 'Deposit').click();
    await nextFrame(page);
    await expect(page.locator('[aria-roledescription=chart]')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Deposit' })).toBeVisible();
    await page.evaluate(() => window.rename('Amount'));
    await expect(page.getByLabel('Amount')).toBeFocused();
  });
});
