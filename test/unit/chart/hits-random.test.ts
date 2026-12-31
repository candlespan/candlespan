import { expect, test } from 'vitest';
import { hitsAt, whoGets } from '../../../src/chart/hits.ts';
import type { Hit, Layer } from '../../../src/module-types.ts';
import { drawnPanes } from '../../helpers/drawn-panes.ts';
import { numbers } from '../../helpers/numbers.ts';

const hold = { move() {}, release() {}, cancel() {} };

/** A stop that is guarded, and a line beside it. */
function cases() {
  const next = numbers(1);
  return Array.from({ length: 20_000 }, () => {
    const [apart, y, touch] = [next(0, 20), next(-8, 28), next(0, 1) === 1];
    const selected = ([null, 'Stop', 'Line'] as const)[next(0, 2)]!;
    const lineDrags = next(0, 1) === 1;
    const layerOf = (title: string, at: number, more: Partial<Hit>): Layer => ({
      draw() {},
      hit: () => ({ distance: Math.abs(y - at), title, selected: selected === title, press() {}, ...more }),
    });
    const layers = [
      layerOf('Stop', 0, { guarded: { open: () => null }, drag: () => hold }),
      layerOf('Line', apart, lineDrags ? { drag: () => hold } : {}),
    ];
    const reached = whoGets(
      hitsAt(drawnPanes({ main: next(0, 1) ? layers : layers.reverse() }), { x: 10, y: 120 }, touch),
    );
    return { apart, y, touch, selected, lineDrags, reached };
  });
}

// The rule once more, from the other side: who may move or be pressed, and not who gets it.
const isNear = (distance: number, touch: boolean, reach = 22) => distance <= (touch ? reach : 6);

test('the stop moves only if it is selected or alone, and the line too', () => {
  let moved = 0;
  const wrong = cases().filter(({ apart, y, touch, selected, lineDrags, reached }) => {
    const [stop, line] = [isNear(Math.abs(y), touch), isNear(Math.abs(y - apart), touch, 22)];
    const isAlone = (other: boolean) => !other;
    const may = {
      Stop: stop && selected !== 'Line' ? selected === 'Stop' || isAlone(line) : stop && isAlone(line),
      Line: lineDrags && line && (selected === 'Line' || isAlone(stop)),
    };
    if (reached.drag) {
      moved++;
    }
    const title = reached.drag?.hit.title as 'Stop' | 'Line' | undefined;
    return title ? !may[title] : may.Stop || may.Line;
  });
  expect(wrong).toEqual([]);
  expect(moved).toBeGreaterThan(5000);
});

test('both count exactly if there is a list, and then nobody is pressed', () => {
  let lists = 0;
  const wrong = cases().filter(({ apart, y, touch, lineDrags, reached: { press, list, menu } }) => {
    const [stop, line] = [isNear(Math.abs(y), touch), isNear(Math.abs(y - apart), touch)];
    if (list.length) {
      lists++;
    }
    if (stop && line) {
      return list.length !== 2 || press || menu.length;
    }
    // Without the stop a finger has to be nearer to a line that it can only press.
    const pressed = stop ? 'Stop' : isNear(Math.abs(y - apart), touch, lineDrags ? 22 : 12) ? 'Line' : undefined;
    return list.length > 0 || press?.hit.title !== pressed;
  });
  expect(wrong).toEqual([]);
  expect(lists).toBeGreaterThan(3000);
});
