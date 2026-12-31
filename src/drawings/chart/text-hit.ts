import type { TextShape } from '../tools/define.ts';

/** CSS pixels, and a share of the size. As the chart paints a text, with the background around it. */
const [BESIDE, HALF] = [2, 0.65];

/** Whether a point is on a painted text. */
export function textHit(): (shape: TextShape, fontFamily: string, x: number, y: number) => boolean {
  let context: CanvasRenderingContext2D | undefined;
  return ({ text, at: [left, middle], align = 'left', size = 12 }, fontFamily, x, y) => {
    if (Math.abs(y - middle) > HALF * size) {
      return false;
    }
    context ??= document.createElement('canvas').getContext('2d')!;
    context.font = `${size}px ${fontFamily}`;
    const { width } = context.measureText(text);
    const from = left - (align === 'left' ? 0 : align === 'center' ? width / 2 : width);
    return x >= from - BESIDE && x <= from + width + BESIDE;
  };
}
