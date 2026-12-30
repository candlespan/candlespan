import { translate } from '../text.ts';
import { scaleOfOthers, type Other } from './others.ts';
import { relativeRules } from './relative-rules.ts';
import { percentOf, percentText, percentTicks } from './relative.ts';
import type { ChosenScale, RelativeRules } from './scale-in-use.ts';

export const percent: RelativeRules = /* @__PURE__ */ relativeRules({
  name: 'percent',
  axis(axis, base, spacing, { locale }) {
    const { prices, digits } = percentTicks(axis, base, spacing);
    const textWith = (decimals: number) => (price: number) => percentText(percentOf(price, base), decimals, locale);
    return { ticks: prices, relative: { tick: textWith(digits), tag: textWith(2) } };
  },
  since: (bar, language) => translate(language, '% since the close of {bar}', { bar }),
  none: (bar, language) => translate(language, 'No percentage: at or below 0 at the close of {bar}', { bar }),
});

/** With other symbols in the main pane it is never prices, whatever was chosen. */
export function scaleWith(chosen: ChosenScale, others: readonly Other[]): ChosenScale {
  const rules = scaleOfOthers(others);
  return rules ? { ...chosen, labels: (chosen.labels ?? percent).with(rules) } : chosen;
}
