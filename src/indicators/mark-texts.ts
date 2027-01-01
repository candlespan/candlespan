// The texts of marks as numbers, so that whatever moves or cuts the values of a plot does the same with them.

/** A longer one is no mark but a sentence. */
export const MOST_LETTERS = 40;

/** Of different ones, for one indicator. It can write another one at every bar and with every price. */
const MOST_TEXTS = 100_000;

export const TOO_MANY_TEXTS = `has one text too many: ${MOST_TEXTS.toLocaleString('en')} different ones are the most`;

/** Of one indicator, and it lives as long as the values that have its numbers. */
export class MarkTexts {
  private readonly texts = new Map<number, string>();
  private readonly numbers = new Map<string, number>();
  private next = 0;

  /** NaN for an empty one: there would be nothing to read. Null for one too many. */
  numberOf(text: string): number | null {
    if (!text) {
      return NaN;
    }
    const known = this.numbers.get(text);
    if (known !== undefined) {
      return known;
    }
    if (this.numbers.size >= MOST_TEXTS) {
      return null;
    }
    this.numbers.set(text, this.next);
    this.texts.set(this.next, text);
    return this.next++;
  }

  /** Undefined for NaN: there is no mark. */
  textAt(number: number): string | undefined {
    return this.texts.get(number);
  }

  /** `lists`: all values that are still there. Once half of the room is taken, the texts of no value go. */
  tidy(lists: readonly Float64Array[]): void {
    if (this.numbers.size <= MOST_TEXTS / 2) {
      return;
    }
    const used = new Set<number>();
    for (const list of lists) {
      for (const number of list) {
        used.add(number);
      }
    }
    for (const [number, text] of this.texts) {
      if (used.has(number)) {
        continue;
      }
      this.texts.delete(number);
      this.numbers.delete(text);
    }
  }
}
