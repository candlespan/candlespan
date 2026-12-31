import { expect, test } from 'vitest';
import { readAlert } from '../../../src/alerts/read.ts';
import { texts } from '../../../src/alerts/texts.ts';
import { readChanges, readNew } from '../../../src/alerts/values.ts';
import { alertAt } from '../../helpers/some-alerts.ts';

const AAPL = { id: 'AAPL', tickSize: 0.05 };
const ALL = { available: ['reaches', 'up', 'down'], channels: { push: 'Push' } } as const;

test('a new alert reaches from both sides, has no text, and stands on a step', () => {
  expect(readNew({ symbolId: 'AAPL', price: 0.05 * 3 }, AAPL, ALL)).toEqual({
    symbolId: 'AAPL',
    tickSize: 0.05,
    text: '',
    paused: false,
    channels: [],
    rule: { kind: 'price', price: 0.15, when: 'reaches' },
  });
});

test('a wrong value says what is wrong', () => {
  const add = (more: object) => () => readNew({ symbolId: 'AAPL', price: 103, ...more } as never, AAPL, ALL);
  expect(add({ price: 103.02 })).toThrow(
    'alerts: the price 103.02 is between two steps of 0.05. The nearest one is 103',
  );
  expect(add({ price: '103' })).toThrow('"price" must be a number');
  expect(add({ when: 'sideways' })).toThrow('"when" must be one of');
  expect(add({ text: 5 })).toThrow('"text" must be a text');
  expect(add({ channels: ['push', 'push'] })).toThrow('"channels"');
  expect(add({ channels: ['fax'] })).toThrow('has no "fax"');
  expect(add({ symbolId: 'MSFT' })).toThrow(texts.otherSymbol);
});

test('an alert of another symbol can be paused, but not moved', () => {
  const item = readAlert(alertAt(103, { symbolId: 'MSFT' }));
  expect(readChanges(item, { paused: true }, AAPL, ALL)).toMatchObject({ paused: true, rule: item.rule });
  expect(() => readChanges(item, { rule: { ...item.rule, price: 104 } }, AAPL, ALL)).toThrow(texts.otherSymbol);
  expect(() => readChanges(item, { fired: null } as never, AAPL, ALL)).toThrow('"fired" cannot be changed');
  // One that was made with other steps can still be paused.
  expect(readChanges(readAlert(alertAt(103.02)), { paused: true }, AAPL, ALL)).toMatchObject({
    rule: { price: 103.02 },
  });
});

test('what the page has left out cannot be chosen, but an alert keeps what it has', () => {
  const only = { available: ['up'], channels: {} } as const;
  expect(readNew({ symbolId: 'AAPL', price: 103 }, AAPL, only).rule.when).toBe('up');
  expect(() => readNew({ symbolId: 'AAPL', price: 103, when: 'down' }, AAPL, only)).toThrow(
    '"when" must be one of \'up\'',
  );
  expect(() => readNew({ symbolId: 'AAPL', price: 103 }, AAPL, { ...only, available: [] })).toThrow(texts.readOnly);
  const item = readAlert(alertAt(103, { when: 'down', channels: ['push'] }));
  expect(readChanges(item, { rule: { ...item.rule, price: 104 } }, AAPL, only)).toMatchObject({
    rule: { price: 104, when: 'down' },
    channels: ['push'],
  });
});

test('a page that is wrong about the whole of it is told so', () => {
  expect(() => readNew(undefined as never, AAPL, ALL)).toThrow('alerts: expected { symbolId, price }');
  expect(() => readNew({ symbolId: 'AAPL', price: 103, paused: 1 } as never, AAPL, ALL)).toThrow(
    'alerts: "paused" must be true or false',
  );
  expect(() => readNew({ symbolId: 'AAPL', price: 103, when: 'over' } as never, AAPL, ALL)).toThrow(
    `"when" must be one of 'reaches', 'up', 'down'`,
  );
  const item = readAlert(alertAt(103));
  expect(() => readChanges(item, null as never, AAPL, ALL)).toThrow(
    'alerts: "nothing" cannot be changed, only rule, text, paused, channels',
  );
  expect(() => readChanges(item, { paused: 1 } as never, AAPL, ALL)).toThrow('alerts: "paused" must be true or false');
});

test('another direction at the same price is a change of the price rule too', () => {
  const item = readAlert(alertAt(103));
  expect(readChanges(item, { rule: { ...item.rule, when: 'up' } }, AAPL, ALL).rule).toEqual({
    kind: 'price',
    price: 103,
    when: 'up',
  });
  // Without a symbol on the chart nobody can check the step.
  expect(() => readChanges(item, { rule: { ...item.rule, when: 'up' } }, undefined, ALL)).toThrow(texts.otherSymbol);
});

test('a large price that is counted in ticks stands on a step', () => {
  const large = { id: 'AAPL', tickSize: 0.01 };
  expect(readNew({ symbolId: 'AAPL', price: 100_000_000_017 * 0.01 }, large, ALL).rule.price).toBe(1_000_000_000.17);
  expect(() => readNew({ symbolId: 'AAPL', price: 1_000_000_000.575 }, large, ALL)).toThrow('is between two steps');
});
