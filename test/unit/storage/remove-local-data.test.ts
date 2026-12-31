import { expect, test, vi } from 'vitest';
import { removeFrom } from '../../../src/storage/remove-local-data.ts';
import { memoryStorage } from '../../helpers/storage/memory-storage.ts';

const KEYS = [
  'candlespan/ann/person',
  'theme',
  'candlespan/ann/chart/main',
  'candlespan/ann2/person',
  'candlespan/ann%2Fb/person',
  'candlespan/bob/chart/main',
];
const LEFT = KEYS.filter((key) => !key.startsWith('candlespan/ann/'));

function filled() {
  const storage = memoryStorage();
  for (const key of KEYS) {
    storage.setItem(key, 'x');
  }
  return storage;
}
const keysIn = (storage: ReturnType<typeof filled>) => Array.from({ length: storage.length }, (_, i) => storage.key(i));

test('every key of this trader in both, and all others stay', async () => {
  const [local, session] = [filled(), filled()];
  const remove = vi.fn<(name: string) => Promise<void>>(async () => {});
  await removeFrom('ann', { local: () => local, session: () => session }, remove);
  expect(remove.mock.calls).toEqual([['candlespan/ann/work']]);
  expect([keysIn(local), keysIn(session)]).toEqual([LEFT, LEFT]);
});

test('one of them throws: the others are emptied, and it rejects with the reason', async () => {
  const session = filled();
  const local = () => {
    throw new Error('denied');
  };
  const remove = vi.fn<(name: string) => Promise<void>>(() => Promise.reject(new Error('later')));
  await expect(removeFrom('ann', { local, session: () => session }, remove)).rejects.toThrow('denied');
  expect(remove).toHaveBeenCalledTimes(1);
  expect(keysIn(session)).toEqual(LEFT);
});

test('an empty id rejects', async () => {
  await expect(removeFrom('')).rejects.toThrow(TypeError);
});
