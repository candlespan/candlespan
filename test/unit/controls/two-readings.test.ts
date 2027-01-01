// "1,500" is 1500 for an American and 1.5 for a German. A field for a number says so and takes neither.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Field } from '../../../src/controls/inputs.ts';
import type { InputValues } from '../../../src/indicators/define.ts';
import { openSettings } from '../../../src/indicators/settings-form.ts';
import { settingsSection } from '../../../src/menus/settings-form.ts';
import type { ModuleChart } from '../../../src/module-types.ts';
import { translate } from '../../../src/text.ts';
import type { DomElement } from '../../helpers/fake-dom.ts';
import { stubPage } from '../../helpers/stub-page.ts';

let page: ReturnType<typeof stubPage>;
beforeEach(() => void (page = stubPage()));
afterEach(() => vi.unstubAllGlobals());

const text: ModuleChart['text'] = (english, values) => translate({}, english, values);
const size = { type: 'number', label: 'Size', default: 2, min: 0 } as const;

/** What is typed into a field, what is stored of it, and the reason that stands below it. */
type Typing = (typed: string) => readonly [value: unknown, reason: string | undefined];
const reasonIn = (root: DomElement) =>
  root
    .all('div')
    .map((each) => (each.getAttribute('aria-live') && each.textContent) || '')
    .find(Boolean);

/** In the settings of the chart. What is typed counts with Enter. */
function chartSettings(locale: string, field: Field = size): Typing {
  const settings = { now: { size: field.default }, from: {}, fixed: [], set: vi.fn() };
  const { element, show } = settingsSection(
    { title: 'own', fields: { size: field }, settings: settings as never },
    { text, reportError() {} },
    () => locale,
  );
  show();
  const root = element as unknown as DomElement;
  const [input] = root.all('input');
  return (typed) => {
    settings.set.mockClear();
    input!.value = typed;
    input!.fire('input');
    input!.fire('change');
    return [settings.set.mock.lastCall?.[0].size, reasonIn(root)];
  };
}

/** In the settings of an indicator. Each key counts at once. */
function indicatorSettings(locale: string): Typing {
  const indicator = { id: 'acme/size', name: 'Size', inputs: { size }, plots: {} };
  const root = page.createElement('div');
  let inputs: InputValues = { size: 2 };
  const form = openSettings(root as unknown as HTMLElement, {}, { indicator, inputs } as never, text, {
    change: (next) => form.setInputs((inputs = next)),
    close() {},
    report(error) {
      throw error;
    },
  });
  form.speak({ locale });
  const [input] = root.all('input');
  return (typed) => {
    input!.value = typed;
    input!.fire('input');
    return [inputs.size, reasonIn(root)];
  };
}

test('settings of the chart: two readings are refused with both of them', () => {
  expect(chartSettings('en')('1,500')).toEqual([undefined, 'Can be read as 1.500 or 1,500']);
  expect(chartSettings('en')('+1,500')).toEqual([undefined, 'Can be read as 1.500 or 1,500']);
  expect(chartSettings('de')('1.500')).toEqual([undefined, 'Can be read as 1,500 or 1.500']);
  expect(chartSettings('en', { ...size, type: 'percent' })('1,500%')).toEqual([
    undefined,
    'Can be read as 1.500 or 1,500',
  ]);
  // With the wide digits of a Japanese keyboard.
  expect(chartSettings('ja', { ...size, type: 'percent' })('１，５００％')[1]).toBe('Can be read as 1.500 or 1,500');
});

test('settings of an indicator: two readings are refused, and the chart keeps what it had', () => {
  expect(indicatorSettings('en')('1,500')).toEqual([2, 'Can be read as 1.500 or 1,500']);
  expect(indicatorSettings('de')('1.500')).toEqual([2, 'Can be read as 1,500 or 1.500']);
});

test('one reading is taken as before, and what is no number says so', () => {
  for (const settings of [chartSettings, indicatorSettings]) {
    for (const locale of ['en', 'de', 'pl', 'ja']) {
      const type = settings(locale);
      for (const typed of ['1.5', '1,5']) {
        expect(type(typed), `${locale} ${typed}`).toEqual([1.5, undefined]);
      }
      for (const typed of ['0.125', '0,125']) {
        expect(type(typed), `${locale} ${typed}`).toEqual([0.125, undefined]);
      }
      expect(type('1500')).toEqual([1500, undefined]);
      expect(type('much')[1]).toBe('Not a number');
      expect(type('-1')[1]).toBe('At least 0');
    }
    expect(settings('en')('1.500')).toEqual([1.5, undefined]);
    expect(settings('de')('1,500')).toEqual([1.5, undefined]);
  }
  // Whole numbers have a reason of their own.
  expect(chartSettings('en', { ...size, type: 'integer' })('1,500')).toEqual([undefined, 'Whole numbers only']);
});
