import { expect, test } from 'vitest';
import type { FrameLayout } from '../../../src/chart/frame-layout.ts';
import { OlderBars } from '../../../src/chart/older-bars.ts';
import type { Layer } from '../../../src/module-types.ts';
import { bar } from '../../helpers/bars.ts';

const bars = Array.from({ length: 2000 }, (_, i) => bar(i));

/** How many bars go from a chart that shows 100 bars, up to `to`, and keeps `most`. */
function spare({
  length = 2000,
  most = 1000,
  layers = [],
  to = length - 1,
}: { length?: number; to?: number; most?: number | false; layers?: Partial<Layer>[] } = {}): number {
  const older = new OlderBars();
  const layout = {
    width: 800,
    view: { barWidth: 8, rightOffset: length - 1 - to },
    visible: { from: to - 99, to },
  } as FrameLayout;
  const panes = [{ layers: layers.map((layer) => ({ draw() {}, ...layer })) }];
  older.needed(layout, length, panes);
  return older.spare(layout, bars.slice(0, length), panes, most);
}

test('a tenth above the limit all that is above it goes, and not before', () => {
  expect([spare({ length: 1100 }), spare({ length: 1101 }), spare(), spare({ most: false })]).toEqual([
    0, 101, 1000, 0,
  ]);
});

test('nothing goes while the last bar is out of sight', () => {
  expect(spare({ to: 1998 })).toBe(0);
});

test('what a layer needs before the first visible bar stays', () => {
  expect([
    spare({ layers: [{ history: 1400 }] }),
    spare({ layers: [{ history: 1850 }] }),
    spare({ layers: [{ history: Infinity }] }),
  ]).toEqual([500, 0, 0]);
});

test('a layer that needs one of them keeps all', () => {
  const from = (time: number): Partial<Layer> => ({ needsBefore: (first) => time < first });
  expect([spare({ layers: [from(1000)] }), spare({ layers: [{}, from(999)] })]).toEqual([1000, 0]);
});
