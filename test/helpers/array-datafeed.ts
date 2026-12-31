import type { Bar, Datafeed } from '../../src/types.ts';

type Request = Parameters<Datafeed['getBars']>[0];

/** Serves history from an array, at most `cap` bars per request. */
export class ArrayDatafeed implements Pick<Datafeed, 'getBars' | 'subscribeBars'> {
  readonly requests: Omit<Request, 'symbol'>[] = [];
  readonly bars: readonly Bar[];
  readonly cap: number;

  constructor(bars: readonly Bar[], cap = Infinity) {
    this.bars = bars;
    this.cap = cap;
  }

  async getBars({ interval, before = Infinity, limit }: Request): Promise<Bar[]> {
    this.requests.push({ interval, before, limit });
    let end = 0;
    for (let high = this.bars.length; end < high;) {
      const middle = (end + high) >> 1;
      if (this.bars[middle]!.time < before) {
        end = middle + 1;
      } else {
        high = middle;
      }
    }
    return this.bars.slice(Math.max(0, end - Math.min(limit, this.cap)), end);
  }

  subscribeBars(): () => void {
    return () => {};
  }
}
