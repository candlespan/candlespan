/** Half of a tag with one line. */
export const HALF = 9;
/** From one line of a tag to the next. */
const LINE = 14;
/** From the middle of one tag to the next: a pixel of the axis is between them. */
const GAP = 2 * HALF + 1;

interface Block {
  readonly sum: number; // of where each of its tags wants the first one to be
  readonly count: number;
}

/** The middles, GAP apart, between `top` and `bottom`, each as near to what it wants as the others let it. `wanted` is in order. */
function spread(wanted: readonly number[], top: number, bottom: number): number[] {
  // Tags that touch are a block, which stands around the middle of them, so with every price it moves a little and never jumps.
  const blocks: Block[] = [];
  const first = ({ sum, count }: Block) => Math.max(top, Math.min(bottom - (count - 1) * GAP, sum / count));
  for (const y of wanted) {
    let block: Block = { sum: y, count: 1 };
    for (let above = blocks.at(-1); above && first(above) + above.count * GAP > first(block); above = blocks.at(-1)) {
      blocks.pop();
      block = { sum: above.sum + block.sum - above.count * block.count * GAP, count: above.count + block.count };
    }
    blocks.push(block);
  }
  return blocks.flatMap((block) => Array.from({ length: block.count }, (_, i) => first(block) + i * GAP));
}

const room = (top: number, bottom: number) => (bottom < top ? 0 : Math.floor((bottom - top) / GAP) + 1);

/**
 * Where the middles of tags stand that want to be at `wanted`, so that all of them can be read. The tag of the last price stays
 * where it is. One out of view stays there, and if there is no room for all, nobody moves. The chart itself keeps a tag inside
 * of the pane, so one that is only cut by an edge stays as it was too.
 */
export function tagsApart(
  wanted: readonly number[],
  height: number,
  last: { readonly y: number; readonly lines: number } | null,
): number[] {
  const inside = (y: number, half = HALF) => Math.max(half, Math.min(height - half, y));
  const seen = [...wanted.keys()]
    .filter((i) => wanted[i]! >= 0 && wanted[i]! <= height)
    .sort((a, b) => wanted[a]! - wanted[b]!);
  const ys = seen.map((i) => wanted[i]!);
  const [top, bottom] = [HALF, height - HALF];
  const half = last ? HALF + ((last.lines - 1) * LINE) / 2 : 0;
  const [above, below] = last
    ? [inside(last.y, half) - half - 1 - HALF, inside(last.y, half) + half + 1 + HALF]
    : [bottom, Infinity];
  const [roomAbove, roomBelow] = [room(top, above), room(below, bottom)];
  if (roomAbove + roomBelow < ys.length) {
    return [...wanted];
  }
  const wantAbove = last ? ys.filter((y) => y < last.y).length : ys.length;
  const split = Math.max(ys.length - roomBelow, Math.min(roomAbove, wantAbove));
  const placed = [...spread(ys.slice(0, split), top, above), ...spread(ys.slice(split), below, bottom)];
  return wanted.map((y, i) => {
    const at = placed[seen.indexOf(i)];
    return at === undefined || at === inside(y) ? y : at;
  });
}
