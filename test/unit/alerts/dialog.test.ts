import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { AlertForm } from '../../../src/alerts/types.ts';
import { chartWith, fakeBrowser, hit, plainServer } from '../../helpers/alerts-chart.ts';
import type { DomElement } from '../../helpers/fake-dom.ts';
import { alertAt, settle } from '../../helpers/some-alerts.ts';

beforeEach(fakeBrowser);
afterEach(() => vi.unstubAllGlobals());

test('a form of the page that is closed writes nothing any more, least of all for the next person', async () => {
  const [ann, bob] = [plainServer([]), plainServer([])];
  let form!: AlertForm;
  const chart = await chartWith({ source: ann.source, form: (place) => void (form = place) });
  chart.api.create({ symbolId: 'AAPL', price: 103 });
  const { save, fields } = form;
  chart.api.update({ source: bob.source });
  await chart.pass(0);
  expect([form.signal.aborted, chart.api.isOpen]).toEqual([true, false]);
  await save(fields).catch(() => {});
  await settle();
  expect([ann.server.saved, bob.server.saved]).toEqual([[], []]);
});

test('a form of the page that saves a paused alert gets a paused one', async () => {
  const { server, source } = plainServer([]);
  let form!: AlertForm;
  const chart = await chartWith({ source, form: (place) => void (form = place) });
  chart.api.create({ symbolId: 'AAPL', price: 103 });
  void form.save({ ...form.fields, paused: true }).catch(() => {});
  await settle();
  expect(server.saved[0]).toMatchObject({ kind: 'create', value: { paused: true } });
});

test('a trader reads why a change in the form was refused, also when the list brings the newer alert', async () => {
  const { server, source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  chart.api.edit(chart.api.now.all[0]!);
  const input = chart.input('Price');
  input.value = '101';
  input.fire('input');
  server.answer = async () => {
    server.alerts = [alertAt(105, { id: 'at-100' })];
    return { refused: { text: 'Your phone has moved it' } };
  };
  await chart.press('Save');
  await chart.pass(0);
  expect(server.saved).toHaveLength(1);
  expect([chart.said(), ...chart.notices].join(' ')).toContain('Your phone has moved it');
});

test('another price leaves the message of the trader as it is', async () => {
  // As a browser does it: a field of one line has no line breaks.
  const page = document as unknown as { createElement(tag: string): DomElement };
  const { createElement } = page;
  page.createElement = (tag) => {
    const made = createElement(tag);
    let value = '';
    if (tag === 'input') {
      Object.defineProperty(made, 'value', {
        get: () => value,
        set: (next: string) => (value = next.replace(/[\r\n]/g, '')),
      });
    }
    return made;
  };
  const { server, source } = plainServer([alertAt(100, { text: 'Sell half\nCall Ann' })]);
  const chart = await chartWith({ source });
  chart.api.edit(chart.api.now.all[0]!);
  const input = chart.input('Price');
  input.value = '101';
  input.fire('input');
  await chart.press('Save');
  expect(server.saved[0]).toMatchObject({ value: { rule: { price: 101 }, text: 'Sell half\nCall Ann' } });
});

test('an alert at a high price between two steps keeps all of its digits, so it can be saved again', async () => {
  const { source } = plainServer([alertAt(65432.123456)]);
  const chart = await chartWith({ source });
  chart.api.edit(chart.api.now.all[0]!);
  expect(chart.input('Price').value).toBe('65432.123456');
  expect(chart.said()).not.toContain('The nearest price');
});

test('a price with more digits than the field shows stays as it is when only the text is changed', async () => {
  const { server, source } = plainServer([alertAt(12345.000009999)]);
  const chart = await chartWith({ source });
  chart.api.edit(chart.api.now.all[0]!);
  const input = chart.root.all('input').find((each) => each.getAttribute('maxlength') === '200')!;
  input.value = 'Sell half';
  input.fire('input');
  await chart.press('Save');
  expect(server.saved[0]).toMatchObject({ value: { rule: { price: 12345.000009999 }, text: 'Sell half' } });
});

test('a step of the symbol that is another one by now is told in words of a trader', async () => {
  const { server, source } = plainServer([alertAt(100, { tickSize: 0.01 })]);
  const chart = await chartWith({ source }, { tickSize: 0.05 });
  chart.api.edit(chart.api.now.all[0]!);
  const input = chart.input('Price');
  input.value = '100.03';
  input.fire('input');
  await chart.press('Save');
  expect(server.saved).toEqual([]);
  expect(chart.said()).not.toContain('alerts: the price');
  expect(chart.said()).toContain('The nearest price is 100.05');
});

test('notifications that were turned off while the browser asked stay off', async () => {
  let grant = (_: string) => {};
  const shown: string[] = [];
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal(
    'Notification',
    class {
      static requestPermission = () => new Promise((resolve) => (grant = resolve));
      constructor(title: string) {
        shown.push(title);
      }
      close() {}
    },
  );
  const { server, source } = plainServer([alertAt(100)]);
  const chart = await chartWith({ source });
  chart.api.open();
  const control = chart.root
    .all('button')
    .filter((each) => each.getAttribute('role') === 'switch' && !each.isHidden)[1]!;
  control.fire('click', { detail: 1 });
  control.fire('click', { detail: 1 });
  grant('granted');
  await settle();
  server.alerts = [alertAt(100, hit(100))];
  server.changed();
  await settle();
  expect([control.getAttribute('aria-checked'), shown]).toEqual(['false', []]);
});

test('the switches of one person are off for the next one', async () => {
  vi.stubGlobal(
    'AudioContext',
    class {
      resume = () => new Promise(() => {});
      close = async () => {};
    },
  );
  const [ann, bob] = [plainServer([]), plainServer([])];
  const chart = await chartWith({ source: ann.source });
  const sound = () => chart.root.all('button').filter((each) => each.getAttribute('role') === 'switch')[0]!;
  chart.api.open();
  sound().fire('click', { detail: 1 });
  chart.api.update({ source: null });
  chart.api.update({ source: bob.source });
  await chart.pass(0);
  chart.api.open();
  expect(sound().getAttribute('aria-checked')).toBe('false');
});

test('Enter that is held on the bin of a record does not delete it for good', async () => {
  const { server, source } = plainServer([alertAt(100, hit(100))]);
  // The list looks for the row that had the focus.
  const maker = document as unknown as { createElement(tag: string): DomElement };
  const { createElement } = maker;
  maker.createElement = (tag) => {
    const made = createElement(tag);
    const all = () =>
      ['button', 'div'].flatMap((each) => made.all(each)).filter((each) => each.getAttribute('data-focus') !== null);
    return Object.assign(made, { querySelectorAll: all, querySelector: () => all()[0] ?? null });
  };
  const chart = await chartWith({ source });
  chart.api.open();
  // What a browser does with a held key: the button that has the focus by then gets a click each time.
  const page = document as unknown as { activeElement: DomElement };
  chart.root
    .all('button')
    .find(({ title }) => title.startsWith('Delete'))!
    .focus();
  for (const repeat of [false, true, true]) {
    if (page.activeElement.fire('keydown', { key: 'Enter', repeat })) {
      page.activeElement.fire('click', { detail: 0 });
    }
    await settle();
  }
  expect(server.saved).toEqual([]);
});

test('a mistake of the page is reported to the page, and not read by the trader', async () => {
  const { server, source } = plainServer([]);
  const chart = await chartWith({ source, available: ['up'] });
  chart.api.create({ symbolId: 'AAPL', price: 103 });
  chart.api.update({ available: ['down'] });
  await chart.press('Save');
  expect(server.saved).toEqual([]);
  expect(chart.said()).not.toContain('"when"');
  expect(chart.said()).toContain('Not saved');
  expect(chart.errors).toEqual([`alerts: "when" must be one of 'down'`]);
});

test('the form says that the price is there already, also when it has a float error', async () => {
  const chart = await chartWith({ source: plainServer([]).source });
  await chart.show('MSFT', 57 * 0.01);
  chart.api.create({ symbolId: 'MSFT', price: 0.57 });
  expect(chart.said()).toContain('Already at this price');
  const input = chart.input('Price');
  input.value = '0.58';
  input.fire('input');
  expect(chart.said()).not.toContain('Already at this price');
});
