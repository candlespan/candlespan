/** Counts how many older pages a wish has cost: one for each. It asks nobody for a page itself. */
export class LoadBack {
  private key: unknown;
  private oldest = 0;
  private used = 0;

  /**
   * Once in every frame, with the time of the oldest bar. How many pages have arrived since `key` is the wish. It counts anew
   * for another one, and after a reload, whose oldest bar is a later one.
   */
  follow(key: unknown, oldest = -Infinity): number {
    if (key !== this.key || oldest > this.oldest) {
      this.used = 0;
    } else if (oldest < this.oldest) {
      this.used++;
    }
    this.key = key;
    this.oldest = oldest;
    return this.used;
  }
}
