import { expect, test } from 'vitest';
import { SymbolScope } from '../../../src/chart/symbol-scope.ts';

test('the same frozen object until another symbol comes', () => {
  const scope = new SymbolScope('AAPL');
  const first = scope.current;
  scope.follow('AAPL');
  scope.follow('AAPL');
  expect(scope.current).toBe(first);
  expect([Object.isFrozen(first), first.signal.aborted]).toEqual([true, false]);
  scope.follow('MSFT');
  scope.follow('MSFT');
  const second = scope.current;
  expect([Object.isFrozen(second), second.signal.aborted, first.signal.aborted]).toEqual([true, false, true]);
  // What began for a symbol does not go on when the chart comes back to it.
  scope.follow('AAPL');
  expect(scope.current).not.toBe(first);
  expect([scope.current.signal.aborted, second.signal.aborted]).toEqual([false, true]);
});

test('the new scope is there when the old one aborts', () => {
  const scope = new SymbolScope('AAPL');
  const old = scope.current;
  const seen: unknown[] = [];
  old.signal.addEventListener('abort', () => seen.push(scope.current !== old, scope.current.signal.aborted));
  scope.follow('MSFT');
  expect(seen).toEqual([true, false]);
});

test('a listener of the abort that chooses a third symbol: only that scope is open after it', () => {
  const scope = new SymbolScope('AAPL');
  let second: AbortSignal | undefined;
  scope.current.signal.addEventListener('abort', () => {
    second = scope.current.signal;
    scope.follow('TSLA');
  });
  scope.follow('MSFT');
  expect([second?.aborted, scope.current.signal.aborted]).toEqual([true, false]);
  const third = scope.current;
  scope.follow('TSLA');
  expect(scope.current).toBe(third);
});

test('changing until the last listener of the abort has run, also after one that chooses a third symbol', () => {
  const scope = new SymbolScope('AAPL');
  const seen = [scope.changing];
  const { signal } = scope.current;
  signal.addEventListener('abort', () => scope.follow('TSLA'));
  signal.addEventListener('abort', () => seen.push(scope.changing));
  scope.follow('MSFT');
  expect([...seen, scope.changing]).toEqual([false, true, false]);
});

test('end aborts, and what is asked for later is aborted', () => {
  const scope = new SymbolScope('AAPL');
  const { current } = scope;
  scope.end();
  expect(current.signal.aborted).toBe(true);
  expect(scope.current).toBe(current);
});
