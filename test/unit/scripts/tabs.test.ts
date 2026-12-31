import { expect, test, vi } from 'vitest';
import { tabsOf } from '../../../src/scripts/tabs.ts';

// Those of Node are the ones of a browser, for the threads of a process.
const { locks } = navigator;
const goneFor = async (asks: ReturnType<typeof tabsOf>, tab: string) => {
  const gone = vi.fn<(is: boolean) => void>();
  await asks.oneAtATime(
    () => {},
    (isGone) => gone(isGone(tab)),
  );
  return gone.mock.calls;
};

test('a tab is there from its first text until it lets go', async () => {
  const [one, two] = [tabsOf(locks), tabsOf(locks)];
  expect([one.tab === two.tab, await goneFor(two, one.tab)]).toEqual([false, [[true]]]);
  one.hold();
  one.hold();
  expect(await goneFor(two, one.tab)).toEqual([[false]]);
  one.letGo();
  await vi.waitFor(async () => expect(await goneFor(two, one.tab)).toEqual([[true]]));
  one.hold();
  expect(await goneFor(two, one.tab)).toEqual([[false]]);
  one.letGo();
});

test('one that lets go before the browser has granted it leaves no lock', async () => {
  const [one, two] = [tabsOf(locks), tabsOf(locks)];
  one.hold();
  one.letGo();
  await vi.waitFor(async () => expect((await locks.query()).held).toEqual([]));
  expect(await goneFor(two, one.tab)).toEqual([[true]]);
});

test('what is read first is read before it is asked who is there', async () => {
  const [one, two] = [tabsOf(locks), tabsOf(locks)];
  const found: unknown[] = [];
  // A tab that begins in the very moment.
  await two.oneAtATime(
    () => (one.hold(), 'read'),
    (isGone, before) => found.push(before, isGone(one.tab)),
  );
  one.letGo();
  await tabsOf(undefined).oneAtATime(
    () => 'read',
    (isGone, before) => found.push(before, isGone(one.tab)),
  );
  expect(found).toEqual(['read', false, 'read', true]);
});

test('without locks, as on a page without https, every tab counts as gone', async () => {
  const one = tabsOf(undefined);
  one.hold();
  one.letGo();
  expect(await goneFor(one, 'another')).toEqual([[true]]);
});
