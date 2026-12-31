import type { InsideChart } from '../inside-rules.ts';
import { drawSeen } from './what-is-seen.ts';

/** The line below the picture. */
export interface Caption {
  readonly text: string;
  /** Of the broker, at the right end. */
  readonly by: string;
  readonly logo: HTMLImageElement | null;
}

/** In CSS pixels. */
const LINE = 36;
const EDGE = 12;
const LOGO = 20;

/** What stands on the chart now, in its pixels, and the caption below it. */
export function compose({ root, base, overlay, size }: InsideChart['dom'], caption: Caption | null): HTMLCanvasElement {
  const { width, height, pixelWidth, pixelHeight } = size;
  const page = root.ownerDocument.defaultView; // null once that window was closed
  if (!page || !pixelWidth || !pixelHeight) {
    throw new Error('picture: the chart has no size or no window, so there is nothing to see');
  }
  const [scale, line] = [pixelWidth / width, caption ? Math.round((LINE * pixelWidth) / width) : 0];
  const canvas = root.ownerDocument.createElement('canvas');
  Object.assign(canvas, { width: pixelWidth, height: pixelHeight + line });
  const context = canvas.getContext('2d')!;
  const style = page.getComputedStyle(root);
  context.fillStyle = style.backgroundColor;
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (const { canvas: layer } of [base, overlay]) {
    if (layer.width) {
      context.drawImage(layer, 0, 0);
    }
  }

  context.save();
  context.beginPath();
  context.rect(0, 0, pixelWidth, pixelHeight);
  context.clip();
  // A page can show the chart larger or smaller than it is.
  const box = root.getBoundingClientRect();
  const shown = pixelWidth / box.width;
  context.setTransform(shown, 0, 0, shown, -box.left * shown, -box.top * shown);
  drawSeen(context, root, shown);
  context.restore();

  if (caption) {
    context.setTransform(scale, 0, 0, scale, 0, 0);
    write(context, style, caption, width, height);
  }
  return canvas;
}

function write(
  context: CanvasRenderingContext2D,
  style: CSSStyleDeclaration,
  { text, by, logo }: Caption,
  width: number,
  top: number,
): void {
  const middle = top + LINE / 2;
  context.fillStyle = style.getPropertyValue('--candlespan-border');
  context.fillRect(0, top, width, 1);
  Object.assign(context, { fillStyle: style.color, textBaseline: 'middle' });
  const font = (weight: number) => (context.font = `${weight} 12px ${style.fontFamily}`);
  let right = width - EDGE;
  if (by) {
    font(600);
    const wide = Math.min(context.measureText(by).width, width / 2);
    context.fillText(by, right - wide, middle, wide);
    right -= wide + 8;
  }
  if (logo) {
    const wide = Math.min((LOGO * logo.naturalWidth) / logo.naturalHeight, width / 3);
    const high = (wide * logo.naturalHeight) / logo.naturalWidth;
    context.drawImage(logo, right - wide, middle - high / 2, wide, high);
    right -= wide + 8;
  }
  font(400);
  // Narrower letters before a text that is cut.
  context.fillText(text, EDGE, middle, Math.max(1, right - EDGE - 8));
}
