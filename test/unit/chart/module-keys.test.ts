import { expect, test } from 'vitest';
import { ModuleKeys } from '../../../src/chart/module-keys.ts';

const event = {} as KeyboardEvent;

/** A listener for each name, which gives this answer. */
function setup(answers: Record<string, unknown>) {
  const keys = new ModuleKeys();
  const asked: string[] = [];
  const listen = (name: string) => keys.add(() => (asked.push(name), answers[name] as boolean));
  return { keys, asked, listen, removes: Object.keys(answers).map(listen) };
}

test('the newest is asked first, and true ends it', () => {
  const { keys, asked } = setup({ a: true, b: true, c: false });
  expect(keys.take(event)).toBe(true);
  expect(asked).toEqual(['c', 'b']);
});

test('1, "yes" and a promise are not true', () => {
  const { keys, asked } = setup({ a: 1, b: 'yes', c: Promise.resolve(true), d: undefined });
  expect(keys.take(event)).toBe(false);
  expect(asked).toHaveLength(4);
});

test('one that is taken away is not asked any more, and the same one that was added twice still is', () => {
  const keys = new ModuleKeys();
  let asked = 0;
  const listener = () => (asked++, false);
  const [first] = [keys.add(listener), keys.add(listener)];
  first!();
  first!();
  keys.take(event);
  expect(asked).toBe(1);
});

test('one that is added or taken away in a call counts from the next key on', () => {
  const { keys, asked, listen, removes } = setup({ a: false, b: false });
  let change = () => {
    removes[0]!();
    listen('new');
  };
  keys.add(() => (change(), (change = () => {}), false));
  keys.take(event);
  expect(asked.splice(0)).toEqual(['b', 'a']);
  keys.take(event);
  expect(asked).toEqual(['new', 'b']);
});
