// Checked by `npm run check` and never run: every @ts-expect-error has to be an error, and nothing else may be one.
import {
  defineDrawing,
  drawings,
  trendLine,
  type AnyTool,
  type StoredDrawing,
  type Px,
  type ToDraw,
} from '../../src/drawings.ts';
import { createChart, type Datafeed } from '../../src/index.ts';

declare const px: Px;
declare const rest: Omit<ToDraw<{}, 2>, 'points' | 'inputs'>;

const own = defineDrawing({
  id: 'own',
  name: 'Own',
  points: 2,
  inputs: {
    size: { type: 'integer', label: 'Size', default: 1 },
    extend: { type: 'choice', label: 'Extend', options: ['no', 'yes'], default: 'no' },
  },
  shapes({ points, inputs }) {
    const [a, b] = points;
    inputs.size satisfies number;
    inputs.extend satisfies 'no' | 'yes';
    // @ts-expect-error there is no third point
    points[2];
    // @ts-expect-error there is no such input
    inputs.color;
    return [{ line: [a, b], color: 'red' }];
  },
});
own.id satisfies 'own';
export const tools: readonly AnyTool[] = [own, trendLine];

trendLine.shapes({
  ...rest,
  points: [px, px],
  inputs: { color: 'red', width: 1, style: 'solid', extend: 'right', text: '' },
});
trendLine.shapes({
  ...rest,
  // @ts-expect-error it has two points
  points: [px, px, px],
  inputs: { color: 'red', width: 1, style: 'solid', extend: 'right', text: '' },
});
trendLine.shapes({
  ...rest,
  points: [px, px],
  // @ts-expect-error no such option
  inputs: { color: 'red', width: 1, style: 'solid', extend: 'left', text: '' },
});
// @ts-expect-error at most 10
defineDrawing({ id: 'many', name: 'Many', points: 11, inputs: {}, shapes: () => [] });

const named = { id: 'named', name: 'Named', points: 2, inputs: {}, shapes: () => [] } as const;
defineDrawing({ ...named, pointNames: ['Entry', 'Exit'], timeFrom: { 1: 0 }, group: 'Mine', endless: true });
// @ts-expect-error it has two points
defineDrawing({ ...named, pointNames: ['Entry'] });

const many = defineDrawing({
  id: 'many',
  name: 'Many',
  points: 2,
  maxPoints: 9,
  inputs: {},
  shapes({ points, prices }) {
    points satisfies readonly [Px, Px, ...Px[]];
    prices satisfies readonly [number, number, ...number[]];
    points[2] satisfies Px | undefined;
    // @ts-expect-error it can have only two points
    points[2] satisfies Px;
    return [{ line: [points[0], points[1]], color: 'red' }];
  },
});
many satisfies AnyTool;

declare const box: HTMLElement;
declare const options: { symbol: string; interval: '1D'; datafeed: Datafeed };
const chart = createChart(box, { ...options, modules: [drawings({ available: [trendLine, own, many] })] });
const api = chart.modules.drawings!;
const [from, to] = [
  { time: 0, price: 1 },
  { time: 60_000, price: 2, interval: '1m' },
] as const;
api.add({ tool: 'trend-line', points: [from, to], inputs: { extend: 'both' } }) satisfies StoredDrawing;
api.add({ tool: 'own', points: [from, to] });
api.remove(api.copy('key'));
api.change('key', { inputs: { color: '#ff0000' }, points: [from] });
api.undo();
api.use('own');
api.use(null);
api.now.tool satisfies 'trend-line' | 'own' | 'many' | null;
api.now.drawings[0]?.drawing.points[0]?.interval satisfies string | undefined;
api.update({ controls: false, place: box });
api.add({ tool: 'many', points: [from, to] });
api.add({ tool: 'many', points: [from, to, from, to] });
// @ts-expect-error it needs two points
api.add({ tool: 'many', points: [from] });
api.finish();
// @ts-expect-error there is no such tool
api.use('ray');
// @ts-expect-error it has two points
api.add({ tool: 'trend-line', points: [from] });
// @ts-expect-error a setting of the other tool
api.add({ tool: 'trend-line', points: [from, to], inputs: { size: 1 } });
// @ts-expect-error something has to be there to draw with
drawings({});
