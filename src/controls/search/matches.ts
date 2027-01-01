export interface SymbolMatch {
  /** Unique, goes to `resolveSymbol`. */
  symbol: string;
  /** What the trader sees. Default: the symbol. */
  name?: string | undefined;
  description?: string | undefined;
  exchange?: string | undefined;
}

/** A match as the list shows it. An empty text is not shown. */
export type ShownMatch = Readonly<Required<SymbolMatch>> & {
  /** Only where a match can come from several datafeeds. */
  readonly datafeed?: string | undefined;
};

export interface Found {
  readonly matches: ShownMatch[];
  readonly problem: string;
}

const textOf = (value: unknown) => (typeof value === 'string' ? value : '');

/** An answer can have hundreds of them. */
const some = (texts: readonly string[]) => [...texts.slice(0, 3), ...(texts.length > 3 ? ['...'] : [])].join(', ');

/** What the trader sees of a match, in this order. */
export const partsOf = ({ name, exchange, description }: ShownMatch) => [name, exchange, description];

const lookOf = (match: ShownMatch) => partsOf(match).join('\n');

/** Tells whether another one of these matches looks the same. */
export function twinsIn(matches: readonly ShownMatch[]): (match: ShownMatch) => boolean {
  const once = new Set<string>();
  const twice = new Set<string>();
  for (const look of matches.map(lookOf)) {
    (once.has(look) ? twice : once).add(look);
  }
  return (match) => twice.has(lookOf(match));
}

/** The one whose whole symbol or name was typed. None if there are two, such as one company on two exchanges. */
export function typedOut(text: string, matches: readonly ShownMatch[]): ShownMatch | undefined {
  const typed = text.toLowerCase();
  const same = matches.filter(({ symbol, name }) => symbol.toLowerCase() === typed || name?.toLowerCase() === typed);
  return same.length === 1 ? same[0] : undefined;
}

/**
 * Copies of the matches in an answer, so that the page cannot change what was shown before it is picked. `problem` tells
 * which are left out: those without a symbol, and those that differ but have the same symbol, because picking one could
 * load the other. Throws for an answer that is no list, or has nothing else in it.
 *
 * With `flawOf` a match keeps its `datafeed`, and two are the same only if symbol and datafeed are. It returns what is wrong
 * with the datafeed of a match, null for nothing: such a match is left out, and `problem` says so.
 */
export function readMatches(
  answer: unknown,
  flawOf?: (symbol: string, datafeed: string | undefined) => string | null,
): Found {
  if (!Array.isArray(answer)) {
    throw new TypeError('The answer of "search" is no list');
  }
  let nameless = 0;
  const flaws: string[] = [];
  // By symbol and datafeed, and by look, so that an exact repeat is shown once.
  const all = new Map<string, Map<string, ShownMatch>>();
  for (const item of answer as ((SymbolMatch & { datafeed?: unknown }) | null | undefined)[]) {
    const symbol = textOf(item?.symbol);
    if (!symbol) {
      nameless++;
      continue;
    }
    const datafeed = (flawOf && textOf(item!.datafeed)) || undefined;
    const flaw = flawOf?.(symbol, datafeed);
    if (flaw) {
      flaws.push(flaw);
      continue;
    }
    const name = textOf(item!.name) || symbol;
    const texts = { symbol, name, description: textOf(item!.description), exchange: textOf(item!.exchange) };
    const match = datafeed === undefined ? texts : { ...texts, datafeed };
    const id = JSON.stringify([symbol, datafeed]);
    const same = all.get(id) ?? new Map<string, ShownMatch>();
    all.set(id, same.set(lookOf(match), match));
  }
  const matches: ShownMatch[] = [];
  const doubtful: string[] = [];
  for (const same of all.values()) {
    if (same.size > 1) {
      doubtful.push(`"${[...same.values()][0]!.symbol}"`);
    } else {
      matches.push(...same.values());
    }
  }
  const problems: string[] = [];
  if (nameless) {
    problems.push(`${nameless} of ${answer.length} matches have no "symbol"`);
  }
  if (doubtful.length) {
    problems.push(`different matches have the same "symbol": ${some(doubtful)}`);
  }
  if (flaws.length) {
    problems.push(some(flaws));
  }
  const problem = problems.join('; ');
  // "No symbols found" would not be true.
  if (answer.length && !matches.length) {
    throw new TypeError(problem);
  }
  return { matches, problem };
}
