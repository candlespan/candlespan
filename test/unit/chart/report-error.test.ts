import { expect, test, vi } from 'vitest';
import { ErrorReporter, reportError } from '../../../src/chart/report-error.ts';
import { ChartError } from '../../../src/types.ts';

const error = (message: string) => new ChartError('render-failed', message);

test('nothing is told before the code that created the chart has ended, and then in order', async () => {
  const told: string[] = [];
  let onError = ({ message }: ChartError) => void told.push(`first ${message}`);
  const reporter = new ErrorReporter(() => onError);
  reporter.report(error('a'));
  reporter.report(error('b'));
  // The page can still set another one.
  onError = ({ message }) => void told.push(message);
  expect(told).toEqual([]);
  await Promise.resolve();
  expect(told).toEqual(['a', 'b']);
  reporter.report(error('c'));
  expect(told).toEqual(['a', 'b', 'c']);
});

test('nothing is told after the end, also when the handler itself ends it', async () => {
  const told: string[] = [];
  const closed = new ErrorReporter(
    () =>
      ({ message }) =>
        void told.push(message),
  );
  closed.report(error('closed at once'));
  closed.close();
  const reporter = new ErrorReporter(() => ({ message }) => {
    told.push(message);
    reporter.close();
  });
  reporter.report(error('a'));
  reporter.report(error('b'));
  await Promise.resolve();
  reporter.report(error('c'));
  expect(told).toEqual(['a']);
});

test('without a handler, or with one that throws, the error is in the console', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const own = error('a');
  expect(String(own)).toBe('ChartError: a');
  reportError(undefined, own);
  expect(log.mock.calls).toEqual([[own]]);
  const cause = new Error('boom');
  reportError(() => {
    throw cause;
  }, own);
  expect(log.mock.calls[1]).toEqual(expect.arrayContaining([cause, own]));
  log.mockRestore();
});
