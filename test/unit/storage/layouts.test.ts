import { afterEach, expect, test, vi } from 'vitest';
import { layoutsIn } from '../../../src/storage/layouts.ts';
import { memoryStorage } from '../../helpers/storage/memory-storage.ts';

afterEach(() => void vi.unstubAllGlobals());

/** A tab of a browser, whose local storage all tabs share. */
const tabOf = (local = memoryStorage()) => {
  const session = memoryStorage();
  return { local, of: (user: string) => layoutsIn(user, { local: () => local, session: () => session }) };
};

test('the list has the layouts of one trader and nothing else that lies there', () => {
  const { local, of } = tabOf();
  local.setItem('elsewhere', 'of the page');
  const [ann, bob] = [of('ann'), of('bob')];
  ann.all.write('one', '1');
  ann.all.write('two', '2');
  bob.all.write('three', '3');
  ann.tab.write('last', 'one');
  expect([ann.all.names(), bob.all.names()]).toEqual([['one', 'two'], ['three']]);
  expect([ann.all.read('one'), bob.all.read('one')]).toEqual(['1', null]);
  ann.all.write('one', null);
  expect(ann.all.names()).toEqual(['two']);
});

test('a tab goes on with its own, and a new one with that of the last tab', () => {
  const one = tabOf();
  one.of('ann').tab.write('last', 'Morning');
  const two = tabOf(one.local);
  expect(two.of('ann').tab.read('last')).toBe('Morning');
  two.of('ann').tab.write('last', 'Evening');
  expect([one.of('ann').tab.read('last'), two.of('ann').tab.read('last')]).toEqual(['Morning', 'Evening']);
  two.of('ann').tab.write('last', null);
  expect([one.of('ann').tab.read('last'), two.of('ann').tab.read('last')]).toEqual(['Morning', null]);
});

test('it hears of the layouts of this trader in other tabs, and that all of it is gone', () => {
  const { local, of } = tabOf();
  vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: local }));
  const changed = vi.fn<() => void>();
  const leave = of('ann').all.watch(changed);
  const tell = (key: string | null, storageArea: unknown = local) => {
    window.dispatchEvent(Object.assign(new Event('storage'), { key, storageArea }));
    return changed.mock.calls.length;
  };
  expect([
    tell('candlespan/ann/layout-tab/last'),
    tell('candlespan/bob/layouts/one'),
    tell('candlespan/ann/layouts/one', memoryStorage()),
  ]).toEqual([0, 0, 0]);
  expect([tell('candlespan/ann/layouts/one'), tell(null)]).toEqual([1, 2]);
  leave();
  expect(tell(null)).toBe(2);
});
