import type { Batch, DrawList } from '../../src/render/draw-list.ts';

function instances(list: DrawList, shape: Batch['shape']): { numbers: number[]; words: number[] }[] {
  const { words, stride, count } = list.buffers[shape];
  const floats = new Float32Array(words.buffer);
  return Array.from({ length: count }, (_, i) => ({
    numbers: [...floats.subarray(i * stride, (i + 1) * stride)],
    words: [...words.subarray(i * stride, (i + 1) * stride)],
  }));
}

/** The rectangles of the list as the renderer uploads them, in device pixels. */
export function drawnRects(list: DrawList) {
  return instances(list, 'rect').map(({ numbers: [x, y, w, h], words }) => ({
    x: x!,
    y: y!,
    w: w!,
    h: h!,
    color: words[4]!,
  }));
}

/** The same for the line segments. */
export function drawnSegments(list: DrawList) {
  return instances(list, 'line').map(({ numbers: [x0, y0, x1, y1, , width], words }) => ({
    from: [x0!, y0!],
    to: [x1!, y1!],
    width: width!,
    color: words[4]!,
  }));
}

type Edges = [x: number, one: number, other: number];

/** The same for the areas between two edges. `fade` is the slope and the start. */
export function drawnStrips(list: DrawList) {
  return instances(list, 'strip').map(({ numbers: [x0, one0, other0, x1, , one1, other1, slope, start], words }) => ({
    from: [x0!, one0!, other0!] as Edges,
    to: [x1!, one1!, other1!] as Edges,
    color: words[4]!,
    fade: [slope!, start!] as [slope: number, start: number],
  }));
}
