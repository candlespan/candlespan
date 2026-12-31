import { expect, test } from 'vitest';
import { wishes } from '../../../src/links/wishes.ts';

function setup() {
  const applied: string[] = [];
  const wish = wishes((what: string) => void applied.push(what), 'none');
  const module = () => {
    const own = { left: false, unwatch: [] as (() => void)[], run: (run: () => void) => (run(), true) };
    const leave = () => {
      own.left = true;
      for (const end of own.unwatch) {
        end();
      }
    };
    return { own, leave, wish: (what: string) => wish(own, what) };
  };
  return { applied, a: module(), b: module() };
}

test('the last call counts, and when its module leaves the one before it does again', () => {
  const { applied, a, b } = setup();
  a.wish('a');
  b.wish('b');
  b.wish('b2');
  b.leave();
  expect(applied.splice(0)).toEqual(['a', 'b', 'b2', 'a']);
  a.leave();
  expect(applied).toEqual(['none']);
});

test('a module that leaves takes back nothing that another one has set since', () => {
  const { applied, a, b } = setup();
  a.wish('a');
  b.wish('b');
  a.wish('a2');
  b.leave();
  expect(applied).toEqual(['a', 'b', 'a2']);
  b.wish('too late');
  expect(applied).toHaveLength(3);
  expect([a.own.unwatch.length, b.own.unwatch.length]).toEqual([1, 1]);
});
