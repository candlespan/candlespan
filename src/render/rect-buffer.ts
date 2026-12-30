import { InstanceBuffer } from './instance-buffer.ts';

/** x, y, width, height, color. */
export class RectBuffer extends InstanceBuffer {
  constructor() {
    super(5);
  }

  push(x: number, y: number, w: number, h: number, rgba: number): void {
    const i = this.add();
    const { floats } = this;
    floats[i] = x;
    floats[i + 1] = y;
    floats[i + 2] = w;
    floats[i + 3] = h;
    this.words[i + 4] = rgba;
  }
}
