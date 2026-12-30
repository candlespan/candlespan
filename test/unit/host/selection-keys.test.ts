import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';

const log = vi.spyOn(console, 'error');
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterEach(() => expect(log).not.toHaveBeenCalled());

const boom = new Error('boom');
const fail = (): never => {
  throw boom;
};
const event = {} as KeyboardEvent;

/** Two modules in a chart. */
function setup() {
  const [bad, good] = [fakeModule('bad'), fakeModule('good')];
  const chart = new FakeChart();
  chart.host.set([bad, good]);
  return { chart, bad: bad.charts[0]!, good: good.charts[0]!, goodModule: good };
}

const expectOnlyBad = (chart: FakeChart) => {
  expect(chart.errors).toMatchObject([{ code: 'module-failed', module: 'bad', cause: boom }]);
  expect(chart.host.failed).toEqual(['bad']);
};

test('a throw in lost: module-failed once, and the new one has it', () => {
  const { chart, bad, good } = setup();
  const lost = vi.fn();
  bad.takeSelection(fail);
  good.takeSelection(lost);
  expectOnlyBad(chart);
  expect([chart.selection.lose(), lost.mock.calls.length]).toEqual([true, 1]);
});

test('a throw in a key: module-failed once, and the next one is asked', () => {
  const { chart, bad, good } = setup();
  good.addKeys(() => true);
  bad.addKeys(fail);
  expect(chart.keys.take(event)).toBe(true);
  expectOnlyBad(chart);
  chart.keys.take(event);
  expect(chart.errors).toHaveLength(1);
});

test('an async listener takes no key, and one that rejects is a failure', async () => {
  const { chart, bad } = setup();
  bad.addKeys((() => Promise.reject(boom)) as unknown as () => boolean);
  expect(chart.keys.take(event)).toBe(false);
  await vi.waitFor(() => expectOnlyBad(chart));
});

test('a module that leaves gives the selection back and hears nothing, its keys are gone', () => {
  const { chart, bad, goodModule } = setup();
  const [lost, listener] = [vi.fn(), vi.fn(() => true)];
  bad.takeSelection(lost);
  bad.addKeys(listener);
  chart.host.set([goodModule]);
  expect([chart.selection.lose(), chart.keys.take(event)]).toEqual([false, false]);
  expect([lost.mock.calls.length, listener.mock.calls.length]).toEqual([0, 0]);
});

test('after it has left both do nothing', () => {
  const { chart, bad, good, goodModule } = setup();
  const lost = vi.fn();
  good.takeSelection(lost);
  chart.host.set([goodModule]);
  const [give, remove] = [bad.takeSelection(fail), bad.addKeys(fail)];
  expect([chart.keys.take(event), lost.mock.calls.length]).toEqual([false, 0]);
  give();
  remove();
  expect(chart.selection.lose()).toBe(true);
});

test('what is over is not kept, also when it was lost before takeSelection has returned', () => {
  const { chart, bad, good } = setup();
  const lost = vi.fn();
  // Takes it back from whoever takes it.
  bad.takeSelection(() => void bad.takeSelection(() => {}));
  const back = good.takeSelection(lost);
  expect(lost).toHaveBeenCalledTimes(1);
  back();
  expect(chart.selection.lose()).toBe(true);
});

test('a module that is taken out while the one before hears that it has lost: it does not keep the selection', () => {
  const { chart, bad, good, goodModule } = setup();
  good.takeSelection(() => chart.host.set([goodModule]));
  const lost = vi.fn();
  bad.takeSelection(lost);
  expect([chart.selection.lose(), lost.mock.calls.length]).toEqual([false, 0]);
});
