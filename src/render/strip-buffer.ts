import { InstanceBuffer } from './instance-buffer.ts';

/**
 * x and both heights where it begins, x where it ends, color, both heights there, slope and start of the fade. The color
 * has the same place as in a rectangle.
 */
export class StripBuffer extends InstanceBuffer {
  constructor() {
    super(9);
  }

  push(
    x0: number,
    one0: number,
    other0: number,
    x1: number,
    one1: number,
    other1: number,
    rgba: number,
    slope: number,
    start: number,
  ): void {
    const i = this.add();
    const { floats } = this;
    floats[i] = x0;
    floats[i + 1] = one0;
    floats[i + 2] = other0;
    floats[i + 3] = x1;
    this.words[i + 4] = rgba;
    floats[i + 5] = one1;
    floats[i + 6] = other1;
    floats[i + 7] = slope;
    floats[i + 8] = start;
  }
}
