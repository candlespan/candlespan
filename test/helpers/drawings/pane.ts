import type { Shape } from '../../../src/drawings/tools/define.ts';
import { translate } from '../../../src/text.ts';

/** What the shapes of a tool get besides its points. 100 stands at the bottom and 200 at the top of a pane of 300 by 100. */
export const pane = {
  width: 300,
  height: 100,
  barAt: () => undefined,
  y: (price: number) => 200 - price,
  format: (price: number) => price.toFixed(1),
  text: (english: string, values = {}) => translate({}, english, values),
  percent: (change: number) => `+${change.toFixed(2)}%`.replace('+-', '-'),
  number: (value: number, decimals?: number) => (decimals === undefined ? String(value) : value.toFixed(decimals)),
};

/** Each text of a drawing with its place. */
export const texts = (shapes: readonly Shape[]) =>
  shapes.flatMap((shape) => ('text' in shape ? [[shape.text, ...shape.at] as const] : []));
