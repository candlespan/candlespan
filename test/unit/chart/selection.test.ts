import { expect, test } from 'vitest';
import { Selection } from '../../../src/chart/selection.ts';

/** Takes the selection for each name, and tells who has lost it. */
function setup() {
  const selection = new Selection();
  const lost: string[] = [];
  return { selection, lost, take: (name: string) => selection.take(() => void lost.push(name)) };
}

test('the one before hears of it, once', () => {
  const { take, lost } = setup();
  for (const name of ['a', 'b', 'c']) {
    take(name);
  }
  expect(lost).toEqual(['a', 'b']);
});

test('given back: nobody hears, and nothing is selected', () => {
  const { selection, take, lost } = setup();
  const back = take('a');
  back();
  back();
  expect([selection.lose(), lost]).toEqual([false, []]);
});

test('given back too late: the one that has it now keeps it', () => {
  const { selection, lost } = setup();
  const same = () => void lost.push('same');
  const back = selection.take(same);
  selection.take(same);
  back();
  expect([selection.lose(), lost]).toEqual([true, ['same', 'same']]);
});

test('lose: true and told, then false', () => {
  const { selection, take, lost } = setup();
  take('a');
  expect([selection.lose(), selection.lose(), lost]).toEqual([true, false, ['a']]);
});

test('the one before takes it again inside of its lost: the last call stands', () => {
  const { selection, take, lost } = setup();
  selection.take(() => {
    lost.push('a');
    take('a again');
  });
  const back = take('b');
  expect(lost).toEqual(['a', 'b']);
  back();
  expect([selection.lose(), lost.at(-1)]).toEqual([true, 'a again']);
});
