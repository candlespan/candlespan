import { translate } from '../text.ts';
import { formatNumber } from './price-labels.ts';
import { relativeRules } from './relative-rules.ts';
import { indexOf, indexTicks } from './relative.ts';
import type { RelativeRules } from './scale-in-use.ts';

/** Percent in other numbers: 100 stands where 0 % is. A number on its own could be a price, so everywhere but at the ticks it has the word. */
export const index100: RelativeRules = /* @__PURE__ */ relativeRules({
  name: 'index',
  axis(axis, base, spacing, language) {
    const { prices, digits } = indexTicks(axis, base, spacing);
    const write = (price: number, decimals: number) => formatNumber(indexOf(price, base), decimals, language.locale);
    return {
      ticks: prices,
      relative: {
        tick: (price) => write(price, digits),
        tag: (price) => translate(language, 'Index {value}', { value: write(price, 2) }),
      },
    };
  },
  since: (bar, language) => translate(language, 'Index: the close of {bar} = 100', { bar }),
  none: (bar, language) => translate(language, 'No index: at or below 0 at the close of {bar}', { bar }),
});
