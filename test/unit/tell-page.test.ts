import { expect, test, vi } from 'vitest';
import { because, tellInOrder } from '../../src/tell-page.ts';

test('one value after the other: a change inside of onChange waits until it has returned', () => {
  const seen: string[] = [];
  const tell = tellInOrder<number>(
    (value) => {
      seen.push(`begin ${value}`);
      if (value === 1) {
        tell(2);
      }
      seen.push(`end ${value}`);
    },
    (error) => seen.push(String(error)),
    'the scale',
  );
  tell(1);
  expect(seen).toEqual(['begin 1', 'end 1', 'begin 2', 'end 2']);
});

test('what it throws is reported, and the next value still comes', () => {
  const full = new Error('boom');
  const report = vi.fn();
  const onChange = vi.fn((value: number) => {
    if (value === 1) {
      throw full;
    }
  });
  const tell = tellInOrder(onChange, report, 'the scale');
  tell(1);
  expect(report.mock.calls).toEqual([[new Error('"onChange" threw: boom', { cause: full })]]);
  tell(2);
  expect(onChange.mock.calls).toEqual([[1], [2]]);
  expect(report).toHaveBeenCalledTimes(1);
});

test('one that never stops is stopped, and the next change is told again', () => {
  const report = vi.fn();
  let restless = true;
  const onChange = vi.fn((value: number) => {
    if (restless) {
      tell(value + 1);
    }
  });
  const tell = tellInOrder(onChange, report, 'the scale');
  tell(1);
  expect(onChange).toHaveBeenCalledTimes(1000);
  expect(report.mock.calls).toEqual([
    [new Error('"onChange" keeps changing the scale, and is not called for the last change')],
  ]);
  restless = false;
  tell(5);
  expect(onChange).toHaveBeenCalledTimes(1001);
  expect(onChange).toHaveBeenLastCalledWith(5);
  expect(report).toHaveBeenCalledTimes(1);
});

test('because: the reason stands in the message if there is one, whatever foreign code has thrown', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  const causes = [
    new Error('boom'),
    'boom',
    undefined,
    Object.assign(new Error(), { message: Object.create(null) }),
    proxy,
  ];
  expect(causes.map((cause) => because('It failed', cause).message)).toEqual([
    'It failed: boom',
    'It failed',
    'It failed',
    'It failed: unknown reason',
    'It failed',
  ]);
  expect(because('It failed', causes[0]).cause).toBe(causes[0]);
});
