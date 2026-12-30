/**
 * What a formula knows of the bars before those that it gets. For each call of `keep` it has one state, by its place in the formula. So a
 * formula makes the same calls in the same order, however many bars it gets.
 */
export class Memory {
  /** Why there is no result yet, although the next bar may bring one. */
  flaw: string | null = null;
  /** The next bar can change what was given for the ones before it. */
  isOpen = false;
  private readonly kept: object[] = [];
  private next = 0;

  /** The formula goes on with the bars that follow. */
  begin(): void {
    this.next = 0;
  }

  /** The state of this place, which is `start` at first. A list in it is replaced and never written into: a copy has the same one. */
  keep<State extends object>(start: State): State {
    const at = this.next++;
    return (this.kept[at] ??= start) as State;
  }

  /**
   * The values with those before them: `before` of them, or all there are, and then up to the beginning of a block of so many. `skip` is
   * the place of the first new one.
   */
  window<Value>(
    values: readonly Value[],
    before: number,
    block = 1,
  ): { readonly all: readonly Value[]; readonly skip: number } {
    const own = this.keep({ last: [] as readonly Value[] });
    const { length: skip } = own.last;
    const all = skip ? [...own.last, ...values] : values;
    const from = Math.max(0, all.length - before);
    own.last = all.slice(from - (from % block));
    return { all, skip };
  }

  /** To try out a bar that can still change. */
  copy(): Memory {
    const copy = new Memory();
    copy.kept.push(...this.kept.map((state) => ({ ...state })));
    return Object.assign(copy, { flaw: this.flaw, isOpen: this.isOpen });
  }
}
