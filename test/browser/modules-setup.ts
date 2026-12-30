import type { Page } from '@playwright/test';
import type { StudyOptions } from '../helpers/study.ts';
import { mount, nextFrame } from './chart-setup.ts';
import type { MountOptions } from './page.ts';

type Study = ReturnType<Window['harness']['study']>;

declare global {
  interface Window {
    studies: Study[];
    active: Set<unknown>;
  }
}

/** Keeps in window.active what goes on without a chart: intervals, and listeners of the window and the document. */
export async function trackActive(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const active = (window.active = new Set());
    const { setInterval, clearInterval } = window;
    Object.assign(window, {
      setInterval(...args: Parameters<typeof setInterval>) {
        const id = setInterval(...args);
        active.add(id);
        return id;
      },
      clearInterval(id: number) {
        active.delete(id);
        clearInterval(id);
      },
    });
    for (const target of [window, document]) {
      const { addEventListener, removeEventListener } = target as Window;
      Object.assign(target, {
        addEventListener(...args: Parameters<typeof addEventListener>) {
          active.add(args[1]);
          const { signal } = Object(args[2]) as AddEventListenerOptions;
          signal?.addEventListener('abort', () => active.delete(args[1]));
          addEventListener.apply(target, args);
        },
        removeEventListener(...args: Parameters<typeof addEventListener>) {
          active.delete(args[1]);
          removeEventListener.apply(target, args);
        },
      });
    }
  });
}

/** A chart with studies, kept in window.studies. */
export async function mountStudies(
  page: Page,
  studies: { name: string; options?: Pick<StudyOptions, 'own' | 'color'> }[] = [{ name: 'test' }],
  options: MountOptions = {},
): Promise<void> {
  await mount(page, { pages: ['pending'] });
  await page.evaluate(
    ({ studies, options }) => {
      window.chart.chart.destroy();
      window.chart.box.remove();
      window.studies = studies.map(({ name, options }) => window.harness.study(name, options));
      window.chart = window.harness.mount({ ...options, chart: { ...options.chart, modules: window.studies } });
    },
    { studies, options },
  );
  await nextFrame(page);
}

export const errors = (page: Page) =>
  page.evaluate(() => window.chart.errors.map(({ code, message }) => `${code} ${message}`));

/** The texts of all legend rows. */
export const rows = (page: Page) =>
  page.evaluate(() => [...window.chart.box.querySelectorAll('[data-part=legend-row]')].map((row) => row.textContent));

/** Both canvases as one text. */
export const picture = (page: Page) =>
  page.evaluate(() => window.chart.canvas('base').toDataURL() + window.chart.canvas('overlay').toDataURL());
