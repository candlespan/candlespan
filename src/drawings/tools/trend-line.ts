import { COLOR, defineDrawing, EXTEND, STYLE, TEXT, WIDTH, type Px, type Shape } from './define.ts';

const INPUTS = { text: TEXT, color: COLOR, width: WIDTH, style: STYLE, extend: EXTEND };

interface Line {
  readonly points: readonly [Px, Px];
  readonly inputs: {
    readonly color: string;
    readonly width: number;
    readonly style: string;
    readonly extend: 'none' | 'right' | 'both';
    readonly text: string;
  };
  readonly width: number;
}

/** On the line, in the middle of what the pane shows of it. Null: nothing. */
function middleOf([[x0, y0], [x1, y1]]: Line['points'], extend: Line['inputs']['extend'], width: number): Px | null {
  // Nothing extends one that is upright.
  const isUpright = x0 === x1;
  const from = extend === 'both' && !isUpright ? 0 : Math.max(0, Math.min(x0, x1));
  const to = extend === 'none' || isUpright ? Math.min(width, Math.max(x0, x1)) : width;
  if (from > to) {
    return null;
  }
  const x = (from + to) / 2;
  return [x, isUpright ? (y0 + y1) / 2 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0)];
}

const shapes = ({ points, inputs: { color, width, style, extend, text }, width: right }: Line): readonly Shape[] => {
  const at = text ? middleOf(points, extend, right) : null;
  return [
    { line: points, extend: extend === 'none' ? undefined : extend, color, width, dashed: style === 'dashed' },
    ...(at ? [{ text, at, align: 'center', color } as const] : []),
  ];
};

export const trendLine = /* @__PURE__ */ defineDrawing({
  id: 'trend-line',
  name: 'Trend line',
  group: 'Lines',
  icon: 'M6.8 17.2L17.2 6.8M3 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  key: 'KeyT',
  points: 2,
  inputs: INPUTS,
  shapes,
});

/** A trend line that goes on to the right from the start. */
export const ray = /* @__PURE__ */ defineDrawing({
  id: 'ray',
  name: 'Ray',
  group: 'Lines',
  icon: 'M6.8 17.2L20 4M14 4h6v6M3 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  points: 2,
  inputs: { ...INPUTS, extend: { ...EXTEND, default: 'right' } },
  shapes,
});

/** Both sides of the head go back from the tip. None without a direction. */
function headOf([[x0, y0], [x1, y1]]: Line['points'], width: number): readonly (readonly [Px, Px])[] {
  if (x0 === x1 && y0 === y1) {
    return [];
  }
  const back = Math.atan2(y0 - y1, x0 - x1);
  const length = 6 + 3 * width;
  return [-Math.PI / 6, Math.PI / 6].map((turn): readonly [Px, Px] => [
    [x1 + length * Math.cos(back + turn), y1 + length * Math.sin(back + turn)],
    [x1, y1],
  ]);
}

/** To a place, so nothing extends it. */
export const arrow = /* @__PURE__ */ defineDrawing({
  id: 'arrow',
  name: 'Arrow',
  group: 'Lines',
  icon: 'M4 20L20 4M10 4h10v10',
  points: 2,
  inputs: { text: TEXT, color: COLOR, width: WIDTH, style: STYLE },
  shapes({ points, inputs, width }) {
    const [line, ...text] = shapes({ points, inputs: { ...inputs, extend: 'none' }, width });
    const { color, width: thick } = inputs;
    return [line!, ...headOf(points, thick).map((side) => ({ line: side, color, width: thick })), ...text];
  },
});
