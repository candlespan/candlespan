import { expect, test } from 'vitest';
import { symbolList } from '../../helpers/symbol-list.ts';

test('hidden is stored, and shown again leaves nothing in the store', () => {
  const { list } = symbolList({}, [{ symbol: 'SPX' }, { symbol: 'DAX' }]);
  list.change(list.items[0]!, { hidden: true });
  expect(list.items.map(({ hidden }) => hidden)).toEqual([true, undefined]);
  expect(list.saved()[0]).toMatchObject({ symbol: 'SPX', hidden: true });
  list.change(list.items[0]!, { color: '#112233' });
  expect(list.items[0]).toMatchObject({ hidden: true, color: '#112233' });
  list.change(list.items[0]!, { hidden: false });
  expect(list.saved()[0]).not.toHaveProperty('hidden');
});

test('only a boolean', () => {
  const { list } = symbolList({}, [{ symbol: 'SPX' }]);
  expect(() => list.change(list.items[0]!, { hidden: 'yes' as never })).toThrow(
    'compare: "hidden" must be a boolean, got string',
  );
});
