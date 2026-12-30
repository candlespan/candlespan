/** Growing upload data for one kind of shape. An instance is `stride` words: float32 values and a color. */
export abstract class InstanceBuffer {
  readonly stride: number;
  #floats: Float32Array;
  #words: Uint32Array;
  #count = 0;

  constructor(stride: number) {
    this.stride = stride;
    this.#floats = new Float32Array(1024 * stride);
    this.#words = new Uint32Array(this.#floats.buffer);
  }

  get count(): number {
    return this.#count;
  }

  get words(): Uint32Array {
    return this.#words;
  }

  clear(): void {
    this.#count = 0;
  }

  protected get floats(): Float32Array {
    return this.#floats;
  }

  /** Makes room for one more instance and returns where it starts. */
  protected add(): number {
    const start = this.#count * this.stride;
    if (start === this.#floats.length) {
      const bigger = new Float32Array(start * 2);
      // Copy as words: a color read as float32 can be a NaN that does not keep its bits.
      new Uint32Array(bigger.buffer).set(this.#words);
      this.#floats = bigger;
      this.#words = new Uint32Array(bigger.buffer);
    }
    this.#count++;
    return start;
  }
}
