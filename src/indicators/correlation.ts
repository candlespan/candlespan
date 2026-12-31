import { otherSymbols } from '../other-symbols.ts';
import { defineIndicator } from './define.ts';
import type { InputValues } from './define.ts';
import { BLUE, colorOf, lengthOf, VOLATILITY, widthOf } from './parts.ts';

/** Pearson's coefficient of the pairs from `first` to `last`. NaN if one of the two has not moved: then nobody can say. */
function coefficient(one: readonly number[], other: readonly number[], first: number, last: number): number {
  const count = last - first + 1;
  // Counted from the first pair, so that a price that stands still gives exactly 0.
  const [a, b] = [one[first]!, other[first]!];
  let [sumA, sumB] = [0, 0];
  for (let i = first; i <= last; i++) {
    sumA += one[i]! - a;
    sumB += other[i]! - b;
  }
  let [both, squaresA, squaresB] = [0, 0, 0];
  for (let i = first; i <= last; i++) {
    const [x, y] = [one[i]! - a - sumA / count, other[i]! - b - sumB / count];
    both += x * y;
    squaresA += x * x;
    squaresB += y * y;
  }
  return Math.max(-1, Math.min(1, both / Math.sqrt(squaresA) / Math.sqrt(squaresB)));
}

interface Pairs {
  readonly one: readonly number[];
  readonly other: readonly number[];
  /** So many of them make one value. */
  readonly length: number;
}

/** Of each pair with the ones before it. Those in front of the first pair that is another one than in `before` stay as they are. */
function coefficients(
  { one, other, length }: Pairs,
  before: (Pairs & { readonly found: readonly number[] }) | undefined,
): number[] {
  let same = 0;
  if (before?.length === length) {
    while (same < before.found.length && one[same] === before.one[same] && other[same] === before.other[same]) {
      same++;
    }
  }
  const found = before?.found.slice(0, same) ?? [];
  for (let i = found.length; i < one.length; i++) {
    found.push(i < length - 1 ? NaN : coefficient(one, other, i - length + 1, i));
  }
  return found;
}

/** How alike the closes of the chart and of another symbol have moved, from 1 to -1. A trader picks one of `symbols`, and the first is the default. */
/* @__NO_SIDE_EFFECTS__ */
export function correlation<const Name extends string>(symbols: readonly [Name, ...Name[]]) {
  // With a live price only the last pair is another one, and all others would take most of a frame. Each indicator has inputs of its own.
  const last = new WeakMap<InputValues, Pairs & { readonly found: readonly number[] }>();
  return defineIndicator({
    id: 'correlation',
    name: 'Correlation',
    description: 'Correlation coefficient',
    keywords: ['Pearson'],
    group: VOLATILITY,
    inputs: {
      symbol: { type: 'choice', label: 'Symbol', options: symbols, default: symbols[0] },
      length: { ...lengthOf('Length', 20), min: 2 },
      color: colorOf('Color', BLUE),
      width: widthOf('Line width'),
    },
    warmup: ({ length }) => length - 1,
    pane: 'own',
    range: { min: -1.2, max: 1.2 }, // the lines at 1 and -1 would lie on the edges of the pane
    levels: [1, 0, -1],
    decimals: 2,
    plots: { value: { type: 'line', color: 'color', width: 'width' } },
    calculate(bars, inputs, { barsOf }) {
      const { symbol, length } = inputs;
      const others = barsOf?.(otherSymbols, symbol) ?? [];
      // Two markets have other hours and holidays, so only bars that both have count. The others have no value.
      const [places, one, other]: [number[], number[], number[]] = [[], [], []];
      others.forEach((each, i) => {
        if (!each) {
          return;
        }
        places.push(i);
        one.push(bars[i]!.close);
        other.push(each.close);
      });
      const pairs = { one, other, length };
      const found = coefficients(pairs, last.get(inputs));
      last.set(inputs, { ...pairs, found });
      const value = bars.map(() => NaN);
      places.forEach((place, i) => (value[place] = found[i]!));
      return { value };
    },
  });
}
