import { expect, test, vi } from 'vitest';
import { FakeChart, fakeModule } from '../../helpers/fake-module.ts';

test('a module that keeps what is saved is asked no more once it has left, and one that has left cannot begin', () => {
  const chart = new FakeChart();
  const listener = vi.fn();
  const own = fakeModule('layouts', ({ whole }) => whole.saving.watch(listener, () => false));
  chart.host.set([own]);
  expect(chart.linkCalls).toEqual([['keep', listener]]);
  chart.host.set([]);
  expect(chart.linkCalls.at(-1)).toEqual(['end', listener]);
  own.charts[0]!.whole.saving.watch(listener, () => false);
  own.charts[0]!.whole.saving.open({});
  expect(chart.linkCalls).toHaveLength(2);
});

test('afterHold: nothing of a module that has left meanwhile, but what its cleanup has to say', () => {
  const chart = new FakeChart();
  const told: string[] = [];
  const [early, last, late] = ['early', 'last', 'late'].map((name) => () => void told.push(name)) as [
    () => void,
    () => void,
    () => void,
  ];
  const own = fakeModule(
    'a',
    ({ whole }) =>
      () =>
        whole.afterHold(last),
  );
  chart.host.set([own]);
  const { afterHold, hold } = own.charts[0]!.whole;
  hold(() => {
    afterHold(early);
    chart.host.set([]);
    afterHold(late);
    expect(told).toEqual([]);
  });
  afterHold(late);
  expect(told).toEqual(['last']);
});
