// Whether a chart is in no layout that its trader had before: only then something may come to it that is for new charts.
import { expect, test, vi } from 'vitest';
import { Layouts } from '../../../src/layouts/store.ts';
import type { ChartWithLayouts, LayoutRow, LayoutsHere } from '../../../src/layouts/types.ts';
import type { SavedChart } from '../../../src/module-apis.ts';
import type { ChartState } from '../../../src/types.ts';
import { browserHere, layoutServer, volume } from '../../helpers/layouts-here.ts';

const settled = () => new Promise((resolve) => setImmediate(resolve));
const swing = { id: 'swing', rev: 1, at: 1, value: { version: 1, name: 'Swing', charts: {} } } as LayoutRow;

/** `join(name)`: a chart of the page. `change` as its trader does it. */
function page(here: LayoutsHere, storage?: ReturnType<typeof layoutServer>['storage']) {
  const store = new Layouts(
    here,
    (error) => {
      throw error;
    },
    () => 2,
    storage,
  );
  const join = (name: string) => {
    let saved: SavedChart = {};
    const to = {
      state: () => ({ symbol: 'ACME', interval: '1h' }) as unknown as ChartState,
      settings: () => saved,
      sharesSymbol: () => true,
      show: (next) => void (saved = next),
      go() {},
      hold: (run) => run(),
    } satisfies ChartWithLayouts;
    const joined = store.join(name, to);
    return { ...joined, change: () => joined.changed((saved = volume(0.4)), {}) };
  };
  return { store, join };
}
const later = () => vi.fn<() => void>();

test('without a layout it is, and in the first one, which was made from it. After it has gone and come back it is not', () => {
  const { join } = page(browserHere().tab());
  const [main, second] = [join('main'), join('second')];
  main.change();
  expect([main.isNew(later()), second.isNew(later()), join('third').isNew(later())]).toEqual([true, true, false]);
  second.leave();
  expect(join('second').isNew(later())).toBe(false);
});

test('while the server has not answered nobody knows, and it is told once', async () => {
  const main = page(browserHere().tab(), layoutServer().storage).join('main');
  const tell = later();
  expect([main.isNew(tell), main.isNew(tell)]).toEqual([undefined, undefined]);
  await settled();
  expect([tell.mock.calls.length, main.isNew(tell)]).toEqual([1, true]);
  main.change();
  expect(tell).toHaveBeenCalledTimes(1);
});

test('a layout that has arrived and waits, because somebody types on the page: it is not', async () => {
  const server = layoutServer();
  server.rows.set('swing', swing);
  const here = { ...browserHere().tab(), page: { watch: () => () => {}, whenFree() {} } };
  const { store, join } = page(here, server.storage);
  const main = join('main');
  await settled();
  expect([store.state.loading, store.state.open, main.isNew(later())]).toEqual(['loaded', null, false]);
});
