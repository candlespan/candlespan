import { expect, test } from 'vitest';
import type { Sign } from '../../../src/events/groups.ts';
import type { Looks } from '../../../src/events/looks.ts';
import { paintSign, type SignColors } from '../../../src/events/paint.ts';
import type { Painter } from '../../../src/module-types.ts';
import { news } from '../../helpers/some-events.ts';

test('no sign of the row is wider than the 44 px that it has', () => {
  const painter = new Proxy({} as Painter, { get: () => () => {} });
  const looks = { mark: () => 'M', color: () => undefined } as unknown as Looks;
  const colors: SignColors = {
    up: 'blue',
    down: 'brown',
    other: 'gray',
    text: 'white',
    background: 'black',
    clear: (css) => css,
  };
  const first = { event: news(0), time: 0, place: { index: 0, by: 'gap' as const } };
  for (const total of [1, 2, 99, 100, 10_000]) {
    for (const [buys, sells, kinds] of [
      [total, 0, ['trade']],
      [total - 1, 1, ['trade']],
      [0, 0, ['news']],
      [1, 0, ['trade', 'news']],
    ] as const) {
      const sign: Sign = {
        x: 100,
        y: 378,
        barX: 100,
        isAtPrice: false,
        hasNoRoom: false,
        first,
        parts: [],
        counts: { total, buys, sells, kinds },
      };
      expect(2 * paintSign(painter, sign, looks, colors).halfWidth).toBeLessThanOrEqual(44);
    }
  }
});
