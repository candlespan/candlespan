import type { Owner } from '../module-types.ts';

/** One signal per symbol, for everything that modules begin for that symbol. */
export class SymbolScope {
  private symbol: string;
  private controller = new AbortController();
  private owner = ownerOf(this.controller);
  private aborting = 0; // a count: a listener can choose another symbol, which aborts again

  constructor(symbol: string) {
    this.symbol = symbol;
  }

  /** The same object until the symbol is another one. */
  get current(): Owner {
    return this.owner;
  }

  /** While modules hear of the abort. Until it is over, nobody may be told of the new symbol. */
  get changing(): boolean {
    return this.aborting > 0;
  }

  follow(symbol: string): void {
    if (symbol === this.symbol) {
      return;
    }
    const old = this.controller;
    this.symbol = symbol;
    this.controller = new AbortController();
    this.owner = ownerOf(this.controller);
    // Last: it runs code of modules, which may ask for the new one or choose another symbol again.
    this.aborting++;
    old.abort();
    this.aborting--;
  }

  /** `current` stays the one that is aborted now. */
  end(): void {
    this.controller.abort();
  }
}

const ownerOf = ({ signal }: AbortController): Owner => Object.freeze({ signal });
