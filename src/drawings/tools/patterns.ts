import { COLOR, defineDrawing, STYLE, WIDTH, type Px, type Shape, type DrawingInputValuesOf } from './define.ts';

const INPUTS = { color: COLOR, width: WIDTH, style: STYLE };

// While drawing, the last point stands in for every missing one.
function isSet(points: readonly Px[], i: number): boolean {
  const before = points[i - 1];
  const [x, y] = points[i]!;
  return !before || before[0] !== x || before[1] !== y;
}

function joined(
  points: readonly Px[],
  { color, width, style }: DrawingInputValuesOf<typeof INPUTS>,
  labels: readonly string[],
): Shape[] {
  const shapes: Shape[] = [];
  points.forEach(([x, y], i) => {
    if (!isSet(points, i)) {
      return;
    }
    if (i > 0) {
      shapes.push({ line: [points[i - 1]!, points[i]!], color, width, dashed: style === 'dashed' });
    }
    const text = labels[i];
    if (!text) {
      return;
    }
    // Stand on the side away from the average height of the neighbors.
    const before = points[i - 1]?.[1] ?? y;
    const after = points[i + 1]?.[1] ?? y;
    const offset = y < before / 2 + after / 2 ? -13 : 13;
    shapes.push({ text, at: [x, y + offset], color, align: 'center' });
  });
  return shapes;
}

export const xabcd = /* @__PURE__ */ defineDrawing({
  id: 'xabcd',
  name: 'XABCD pattern',
  group: 'Patterns',
  icon: 'M2 19L7 4L12 14L17 7L22 20L12 14L2 19',
  points: 5,
  inputs: INPUTS,
  shapes({ points, prices, inputs, number }) {
    const { color } = inputs;
    const [x, a, b, c, d] = points;
    const [px, pa, pb, pc, pd] = prices;
    const shapes = joined(points, inputs, ['X', 'A', 'B', 'C', 'D']);
    if (isSet(points, 2)) {
      shapes.push({ fill: [x, a, b], color, opacity: 0.1, outline: false });
    }
    if (isSet(points, 4)) {
      shapes.push({ fill: [b, c, d], color, opacity: 0.1, outline: false });
    }
    function ratio(from: Px, end: number, move: number, base: number) {
      if (!isSet(points, end)) {
        return;
      }
      const to = points[end]!;
      shapes.push({ line: [from, to], color, width: 1, dashed: true });
      const value = Math.abs(move / base);
      if (Number.isFinite(value)) {
        shapes.push({
          text: number(value, 3),
          at: [from[0] / 2 + to[0] / 2, from[1] / 2 + to[1] / 2],
          color,
          align: 'center',
        });
      }
    }
    ratio(x, 2, pb - pa, pa - px);
    ratio(a, 3, pc - pb, pb - pa);
    ratio(b, 4, pd - pc, pc - pb);
    ratio(x, 4, pd - pa, pa - px);
    return shapes;
  },
});

export const headAndShoulders = /* @__PURE__ */ defineDrawing({
  id: 'head-and-shoulders',
  name: 'Head and shoulders',
  group: 'Patterns',
  icon: 'M2 19L5 9L8 16L12 3L16 16L19 9L22 19M2 16H22',
  points: 7,
  inputs: INPUTS,
  shapes({ points, inputs, text }) {
    const shapes = joined(points, inputs, ['', text('Left shoulder'), '', text('Head'), '', text('Right shoulder')]);
    const [x, y] = points[2];
    const [other, top] = points[4];
    if (isSet(points, 4) && other !== x) {
      const slope = (top - y) / (other - x);
      const at = (left: number): Px => [left, y + (left - x) * slope];
      const line = [at(points[0][0]), at(points[6][0])] as const;
      if (line.every((point) => Number.isFinite(point[1]))) {
        shapes.push({ line, color: inputs.color, dashed: true });
      }
    }
    return shapes;
  },
});

export const elliottImpulse = /* @__PURE__ */ defineDrawing({
  id: 'elliott-impulse',
  name: 'Elliott impulse wave',
  group: 'Patterns',
  icon: 'M2 21L6 13L9 17L14 6L17 10L22 2',
  points: 6,
  inputs: INPUTS,
  shapes({ points, inputs }) {
    return joined(points, inputs, ['', '1', '2', '3', '4', '5']);
  },
});

export const elliottCorrection = /* @__PURE__ */ defineDrawing({
  id: 'elliott-correction',
  name: 'Elliott correction wave',
  group: 'Patterns',
  icon: 'M2 4L9 15L15 9L22 21',
  points: 4,
  inputs: INPUTS,
  shapes({ points, inputs }) {
    return joined(points, inputs, ['', 'A', 'B', 'C']);
  },
});
