import type { Batch, DrawList } from './draw-list.ts';
import type { LineBuffer } from './line-buffer.ts';
import { cssColor } from './rgba.ts';
import type { Renderer } from './renderer.ts';

const css = (rgba: number, share = 1) => cssColor(rgba, ((rgba >>> 24) / 255) * share);

type Paint = (context: CanvasRenderingContext2D, buffers: DrawList['buffers'], first: number, end: number) => void;

// One stroke for all segments of a width, because a translucent line has to cover each pixel once.
// shortcut: WebKit covers some twice where a line has more points than pixels. If that is seen, draw it over `mask` too.
function stroke(context: CanvasRenderingContext2D, line: LineBuffer, color: string, first: number, end: number): void {
  const { floats, stride } = line;
  context.strokeStyle = color;
  context.lineCap = context.lineJoin = 'round';
  for (let i = first * stride; i < end * stride;) {
    const width = (context.lineWidth = floats[i + 5]!);
    let x = NaN;
    let y = NaN;
    context.beginPath();
    for (; i < end * stride && floats[i + 5] === width; i += stride) {
      const isDot = floats[i] === floats[i + 2] && floats[i + 1] === floats[i + 3];
      if (floats[i] !== x || floats[i + 1] !== y) {
        context.moveTo(floats[i]!, floats[i + 1]!);
      }
      x = floats[i + 2]!;
      y = floats[i + 3]!;
      // Chromium and WebKit draw no round ends for a line without a length.
      context.lineTo(isDot ? x + 0.01 : x, y);
    }
    // A width that is 0 as a float32 is ignored above, and the line would be as wide as the one before.
    if (width) {
      context.stroke();
    }
  }
}

/** Made for the first translucent line of several widths, because most charts have none. */
let mask: CanvasRenderingContext2D | undefined;

/** Each paints the instances of its buffer from `first` to before `end`. The buffers say what the numbers are. */
const paints: Record<Batch['shape'], Paint> = {
  rect(context, { rect: { floats, words, stride } }, first, end) {
    let color = -1;
    for (let i = first * stride; i < end * stride; i += stride) {
      if (words[i + 4] !== color) {
        context.fillStyle = css((color = words[i + 4]!));
      }
      context.fillRect(floats[i]!, floats[i + 1]!, floats[i + 2]!, floats[i + 3]!);
    }
  },

  line(context, { line }, first, end) {
    const { floats, words, stride } = line;
    const rgba = words[first * stride + 4]!;
    const alpha = (rgba >>> 24) / 255;
    let same = first + 1;
    while (same < end && floats[same * stride + 5] === floats[first * stride + 5]) {
      same++;
    }
    if (same === end || alpha === 1) {
      return stroke(context, line, css(rgba), first, end);
    }
    // Each width is a stroke of its own. A translucent line has to cover each pixel once, so they are drawn opaque first.
    mask ??= document.createElement('canvas').getContext('2d')!;
    const { width, height } = context.canvas;
    Object.assign(mask.canvas, { width, height }); // clears it too
    stroke(mask, line, cssColor(rgba, 1), first, end);
    context.globalAlpha = alpha;
    context.drawImage(mask.canvas, 0, 0);
    context.globalAlpha = 1;
  },

  // Neighbours are one outline: each on its own has soft edges, which would leave a seam between them. An area that comes
  // back the same way is another one, or the two would cancel each other out.
  strip(context, { strip: { floats, words, stride } }, first, end) {
    for (let i = first * stride; i < end * stride;) {
      const from = i;
      const [rgba, slope, start] = [words[i + 4]!, floats[i + 7]!, floats[i + 8]!];
      do {
        i += stride;
      } while (
        i < end * stride &&
        floats[i] === floats[i - stride + 3] &&
        floats[i + 1] === floats[i - stride + 5] &&
        floats[i + 2] === floats[i - stride + 6] &&
        (floats[i + 3]! - floats[i]!) * (floats[i]! - floats[from]!) >= 0 &&
        words[i + 4] === rgba &&
        floats[i + 7] === slope &&
        floats[i + 8] === start
      );
      const none = -start / slope;
      const full = (1 - start) / slope;
      // Without a fade, or with one so far away that it is the same everywhere on a chart, `start` alone says it.
      if (Math.abs(none) + Math.abs(full) < 1e6) {
        const fade = context.createLinearGradient(0, none, 0, full);
        fade.addColorStop(0, css(rgba, 0));
        fade.addColorStop(1, css(rgba));
        context.fillStyle = fade;
      } else {
        context.fillStyle = css(rgba, Math.max(0, Math.min(1, start)));
      }
      context.beginPath();
      context.moveTo(floats[from]!, floats[from + 1]!);
      for (let k = from; k < i; k += stride) {
        context.lineTo(floats[k + 3]!, floats[k + 5]!);
      }
      for (let k = i - stride; k >= from; k -= stride) {
        context.lineTo(floats[k + 3]!, floats[k + 6]!);
      }
      context.lineTo(floats[from]!, floats[from + 2]!);
      context.fill();
    }
  },
};

/** The same picture without WebGL. Only the edges of lines and areas are a little softer or harder. */
export const drawOnCanvas: Renderer['draw'] = (target, width, height, background, { batches, buffers }) => {
  target.save();
  try {
    target.fillStyle = cssColor(background, 1);
    target.fillRect(0, 0, width, height);
    let clip: Batch['clip'] | undefined;
    for (const { shape, clip: next, first, count } of batches) {
      if (next !== clip) {
        clip = next;
        target.restore(); // the only way out of a clip
        target.save();
        target.beginPath();
        // With a negative size it would go to the other side.
        target.rect(
          clip.left,
          clip.top,
          Math.max(0, Math.min(width, clip.right) - clip.left),
          Math.max(0, Math.min(height, clip.bottom) - clip.top),
        );
        target.clip();
      }
      paints[shape](target, buffers, first, first + count);
    }
  } finally {
    target.restore();
  }
};
