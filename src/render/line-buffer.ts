import { InstanceBuffer } from './instance-buffer.ts';

/** x and y of both ends, color, width. The color has the same place as in a rectangle. */
export class LineBuffer extends InstanceBuffer {
  constructor() {
    super(6);
  }

  push(x0: number, y0: number, x1: number, y1: number, width: number, rgba: number): void {
    const i = this.add();
    const { floats } = this;
    floats[i] = x0;
    floats[i + 1] = y0;
    floats[i + 2] = x1;
    floats[i + 3] = y1;
    this.words[i + 4] = rgba;
    floats[i + 5] = width;
  }
}
