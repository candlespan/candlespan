// The time axis has the Gregorian calendar in every language. So has each date beside it.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { layoutsMenu } from '../../src/layouts/menu.ts';
import type { ModuleChart } from '../../src/module-types.ts';
import { quote } from '../../src/quote.ts';
import { earlierView } from '../../src/scripts/editor/earlier-view.ts';
import { translate } from '../../src/text.ts';
import { dark } from '../../src/theme.ts';
import type { ChartState, Readout } from '../../src/types.ts';
import type { DomElement } from '../helpers/fake-dom.ts';
import { settled } from '../helpers/layouts-here.ts';
import { stubPage } from '../helpers/stub-page.ts';

let page: ReturnType<typeof stubPage>;
beforeEach(() => void (page = stubPage()));
afterEach(() => vi.unstubAllGlobals());

const text: ModuleChart['text'] = (english, values) => translate({}, english, values);
const time = new Date(2026, 11, 23, 12).getTime(); // the same day in every timezone
const stateIn = (locale: string) =>
  ({ symbol: 'A', info: { id: 'A' }, live: true, theme: dark, language: { locale } }) as unknown as ChartState;

test('the day that a change is counted from', async () => {
  let box!: DomElement;
  const chart = {
    text,
    main: { format: String },
    addElement: (_: unknown, element: unknown) => ((box = element as DomElement), () => {}),
    scope: () => ({ signal: new AbortController().signal }),
    watch: (listener: (state: ChartState) => void) => listener(stateIn('fa')),
    watchReadout: (listener: (readout: Readout) => void) =>
      listener({ live: true, last: { price: 101, text: '101' } } as unknown as Readout),
    reportError(error: unknown) {
      throw error;
    },
  };
  quote({ since: async () => ({ price: 100, day: '2026-12-23' }) }).attach(chart as unknown as ModuleChart);
  await settled();
  // The month is "Dec", and in the Persian calendar it would be "Dey".
  expect(box.textContent).toContain('since ۲۳ دسامبر');
});

test('the times of a layout: when it was saved, and those of its earlier versions', async () => {
  const id = 'one';
  const store = {
    state: {
      ...{ savedAt: time, onlyOnThisPage: false, saving: 'saved', loading: 'loaded', problem: null, onlyHere: false },
      ...{ canUndo: null, open: id, layouts: [{ id, name: 'Swing', always: null, isNewer: false }] },
    },
    earlier: async () => [{ at: time }],
  };
  const chart = { text, reportError() {}, addElement: () => () => {}, focus() {} };
  const menu = layoutsMenu(store as never, chart as unknown as ModuleChart, () => {});
  const root = page.createElement('div');
  root.append(menu.element as unknown as DomElement);
  menu.show(stateIn('th'));
  const press = (name: string) =>
    root
      .all('button')
      .find((each) => each.textContent.includes(name))!
      .fire('click');
  for (const button of root.all('button')) {
    Object.assign(button, { offsetParent: root });
  }
  press('Swing');
  expect(root.textContent).toMatch(/Saved 23 ธ\.ค\. 2026/);
  press('Earlier versions');
  await settled();
  expect(root.textContent).toMatch(/Back.*23 ธ\.ค\. 2026/);
});

test('the time of an earlier version of a script', () => {
  const events = { pick() {}, restore() {}, again() {}, close() {} };
  const view = earlierView(text, events);
  view.show({ id: 'a', list: [{ version: 3, at: time, source: '' }], picked: null, problem: null } as never, 'th');
  expect(view.element.textContent).toContain('Version 3, 23 ธ.ค. 2026');
});
