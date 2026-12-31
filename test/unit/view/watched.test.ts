import { expect, test, vi } from 'vitest';
import { Watched } from '../../../src/view/watched.ts';

const setup = () => {
  const report = vi.fn<(error: unknown) => void>();
  const watched = new Watched<{ value: number }>((one, other) => one.value === other.value, report);
  const show = (value: { value: number } | null) => {
    watched.put(value);
    watched.tell();
  };
  return { report, watched, show };
};

test('a listener hears at once, then of each change, and what it was told before', () => {
  const { watched, show } = setup();
  const heard: unknown[] = [];
  const end = watched.watch((...given) => heard.push(given));
  const [one, two] = [{ value: 1 }, { value: 2 }];
  show(one);
  show({ value: 1 });
  show(two);
  show(null);
  show(null);
  end();
  show(one);
  expect(heard).toEqual([
    [null, null],
    [one, null],
    [two, one],
    [null, two],
  ]);
  expect(watched.now).toBe(one);
});

test('one that changes the chart: nobody hears the old value after the new one', () => {
  const { watched, show } = setup();
  const heard: (number | undefined)[] = [];
  watched.watch((now) => now?.value === 1 && show({ value: 2 }));
  watched.watch((now) => heard.push(now?.value));
  show({ value: 1 });
  expect(heard).toEqual([undefined, 2]);
});

test('one that throws is reported, and the others go on', () => {
  const { watched, report, show } = setup();
  watched.watch(() => {
    throw new Error('Nope');
  });
  const listener = vi.fn();
  watched.watch(listener);
  show({ value: 1 });
  expect(report.mock.calls.map(([error]) => (error as Error).message)).toEqual([
    'view: a listener threw: Nope',
    'view: a listener threw: Nope',
  ]);
  expect(listener).toHaveBeenLastCalledWith({ value: 1 }, null);
  expect(() => watched.watch(undefined as never)).toThrow(new TypeError('view: "watch" needs a function'));
});

test('a listener that ends another one while it is told', () => {
  const { watched, show } = setup();
  const listener = vi.fn();
  let end = () => {};
  watched.watch((now) => now && end());
  end = watched.watch(listener);
  show({ value: 1 });
  expect(listener).toHaveBeenCalledTimes(1);
});

test('after the end what was there last can be read, and nobody is told anything', () => {
  const { watched, show } = setup();
  show({ value: 1 });
  watched.end();
  const listener = vi.fn();
  watched.watch(listener)();
  show({ value: 2 });
  expect([listener.mock.calls, watched.now]).toEqual([[], { value: 2 }]);
});
