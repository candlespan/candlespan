import { expect, test, vi } from 'vitest';
import { askPage } from '../../../src/events/content.ts';
import { news } from '../../helpers/some-events.ts';

const event = news(0);

test('the page can take a press, but only while it is asked', () => {
  const report = vi.fn();
  let later = () => {};
  expect(askPage(undefined, event, report)).toBe(false);
  expect(askPage(({ preventDefault }) => void (later = preventDefault), event, report)).toBe(false);
  later();
  expect(askPage(({ event, preventDefault }) => event.kind === 'news' && preventDefault(), event, report)).toBe(true);
  expect(report).not.toHaveBeenCalled();
});

test('one that throws is reported and takes nothing, also when it is late', async () => {
  const report = vi.fn();
  const broken = ({ preventDefault }: { preventDefault(): void }) => {
    preventDefault();
    throw new Error('No report');
  };
  expect(askPage(broken, event, report)).toBe(false);
  expect(report.mock.lastCall![0].message).toContain('"onPress" of the events failed for "news-0": No report');
  expect(askPage(async ({ preventDefault }) => broken({ preventDefault }), event, report)).toBe(true);
  await Promise.resolve();
  await Promise.resolve();
  expect(report).toHaveBeenCalledTimes(2);
});
