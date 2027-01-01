import { expect, test } from 'vitest';
import { alerts } from '../../../src/alerts.ts';
import { checkColor, readOptions } from '../../../src/alerts/options.ts';
import type { AlertSource } from '../../../src/alerts/types.ts';

const source: AlertSource = { getAlerts: () => ({ alerts: [] }) };

test('without options there is no source, and what is missing in an update stays', () => {
  expect(readOptions({}, {}).options).toMatchObject({
    source: null,
    color: undefined,
    controls: true,
    plus: false,
    available: ['reaches', 'up', 'down'],
    channels: {},
  });
  const { given } = readOptions({}, { source, color: 'red' });
  expect(readOptions(given, { source: undefined }).options).toMatchObject({ source: null, color: 'red' });
});

test('a wrong option throws before anything changes', () => {
  const wrong = (options: unknown) => () => alerts(options as never);
  expect(wrong({ souce: source })).toThrow('alerts: unknown option "souce"');
  expect(wrong({ source: {} })).toThrow('alerts: "source" must be an object with "getAlerts", or null');
  expect(wrong({ source: { ...source, watch: true } })).toThrow('alerts: "source.watch" must be a function');
  expect(wrong({ source: { ...source, save: {} } })).toThrow('alerts: "source.save" must be a function');
  expect(wrong({ source: { ...source, onlyHere: true } })).toThrow(
    'alerts: "source.onlyHere" is for localAlerts() only',
  );
  expect(wrong({ color: 7 })).toThrow('alerts: "color" must be a color');
  expect(wrong({ onFire: 'beep' })).toThrow('alerts: "onFire" must be a function');
  expect(wrong({ form: {} })).toThrow('alerts: "form" must be a function');
  for (const name of ['controls', 'plus']) {
    expect(wrong({ [name]: 1 })).toThrow(`alerts: "${name}" must be true or false`);
  }
  for (const available of ['up', ['up', 'up'], ['up', 'over']]) {
    expect(wrong({ available })).toThrow(`alerts: "available" must be a list of 'reaches', 'up', 'down'`);
  }
  for (const channels of [['push'], { push: 7 }]) {
    expect(wrong({ channels })).toThrow('alerts: "channels" must be an object with a text for each name');
  }
});

test('the names of the channels are kept as they were given', () => {
  const channels = { push: 'Push', mail: 'E-mail' };
  const { options } = readOptions({}, { channels });
  channels.push = 'Pull';
  expect(options.channels).toEqual({ push: 'Push', mail: 'E-mail' });
});

test('a color is asked for only when there is one', () => {
  const check = (color?: string) => () => checkColor(readOptions({}, { color }).options, (css) => css === 'red');
  expect(check()).not.toThrow();
  expect(check('red')).not.toThrow();
  expect(check('redd')).toThrow('alerts: "color" is no color: "redd"');
});
