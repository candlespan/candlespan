import { defineDrawing, type Shape, type ToDraw } from './define.ts';

/** What both have. The stop ends where the target does, so there is one right edge to drag. */
const PLAN = {
  points: 3,
  time: 'ends',
  timeFrom: { 2: 1 },
  pointNames: ['Entry', 'Target', 'Stop'],
  handles: [
    [0, 0],
    [1, 1],
    [1, 2],
  ],
  // Both can be read on a light and on a dark chart.
  inputs: {
    target: { type: 'color', label: 'Target', default: '#14915f' },
    stop: { type: 'color', label: 'Stop', default: '#dd4254' },
  },
} as const;

/** `side`: 1 for one that gains when the price goes up, -1 for the other. */
function shapes(
  {
    points: [[left, top], [right, targetTop], [, stopTop]],
    prices: [entry, target, stop],
    inputs,
    format,
    text,
    percent,
    number,
  }: ToDraw<typeof PLAN.inputs, 3>,
  side: 1 | -1,
): readonly Shape[] {
  const middle = (left + right) / 2;
  const box = (y: number, color: string): Shape => ({
    fill: [
      [left, top],
      [right, top],
      [right, y],
      [left, y],
    ],
    color,
  });
  // Beyond its box, so that it covers nothing of it.
  const words = (name: string, price: number, y: number, color: string): Shape => ({
    // Below 0 a percentage would say the opposite.
    text: `${name}: ${format(price)}${entry > 0 ? ` (${percent((price / entry - 1) * 100)})` : ''}`,
    at: [middle, y + (y < top ? -12 : 12)],
    align: 'center',
    color,
  });
  const [reward, risk] = [side * (target - entry), side * (entry - stop)];
  // While it is drawn, a point that is missing has the price of the one before.
  const hasStop = stop !== target;
  return [
    box(targetTop, inputs.target),
    ...(hasStop ? [box(stopTop, inputs.stop)] : []),
    words(text('Target'), target, targetTop, inputs.target),
    ...(hasStop ? [words(text('Stop'), stop, stopTop, inputs.stop)] : []),
    ...(reward > 0 && risk > 0
      ? [
          {
            text: text('Risk/reward 1:{ratio}', { ratio: number(reward / risk, 2) }),
            at: [middle, top],
            align: 'center',
            color: inputs.target,
          } as const,
        ]
      : []),
  ];
}

export const longPosition = /* @__PURE__ */ defineDrawing({
  ...PLAN,
  id: 'long-position',
  name: 'Long position',
  group: 'Positions and measure',
  icon: 'M4 4h16v16H4zM4 14h16M12 11V7M9.5 9.5L12 7l2.5 2.5',
  shapes: (drawing) => shapes(drawing, 1),
});

export const shortPosition = /* @__PURE__ */ defineDrawing({
  ...PLAN,
  id: 'short-position',
  name: 'Short position',
  group: 'Positions and measure',
  icon: 'M4 4h16v16H4zM4 10h16M12 13v4M9.5 14.5L12 17l2.5-2.5',
  shapes: (drawing) => shapes(drawing, -1),
});
