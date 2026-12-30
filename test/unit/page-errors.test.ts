import { afterEach, expect, test, vi } from 'vitest';
import { indicatorSets } from '../../src/indicators/sets.ts';
import { layoutStore } from '../../src/layouts.ts';
import { pageErrors, type OnError } from '../../src/page-errors.ts';
import { ChartError } from '../../src/types.ts';
import { browserHere } from '../helpers/layouts-here.ts';
import { chartWithSets } from '../helpers/sets-chart.ts';

afterEach(() => void vi.restoreAllMocks());

const cause = new Error('no socket');
const fails = () => {
  throw cause;
};
const told = (module: string) => [
  [expect.objectContaining({ code: 'module-error', module, message: `Module "${module}": no socket`, cause })],
];

test('the stores of a page tell the error that a chart tells', () => {
  const [ofLayouts, ofSets] = [vi.fn<OnError>(), vi.fn<OnError>()];
  layoutStore({ here: browserHere().tab(), onError: ofLayouts }).watch(fails);
  chartWithSets(
    indicatorSets({ onError: ofSets, storage: { load: async () => null as never, save: fails, watch: fails } }),
  );
  expect(ofLayouts.mock.calls).toEqual(told('layouts'));
  expect(ofSets.mock.calls.slice(0, 1)).toEqual(told('indicators'));
  expect(ofLayouts.mock.calls[0]![0]).toBeInstanceOf(ChartError);
});

test('without onError the console has it, and one that throws holds up nothing', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  let onError: OnError | undefined;
  const report = pageErrors('layouts', () => onError);
  report(cause);
  expect(log.mock.calls).toEqual(told('layouts'));
  onError = fails;
  report('gone');
  expect(log.mock.calls[1]).toEqual([
    'candlespan: onError threw',
    cause,
    'while reporting',
    expect.objectContaining({ message: 'Module "layouts": gone' }),
  ]);
});
