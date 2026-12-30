import type { OtherSymbol, OtherSymbolRules } from './module-types.ts';
import type { OtherRules } from './other-rules.ts';
import { AllSymbols } from './other-symbols/all-symbols.ts';
import { notesOf } from './other-symbols/other-row.ts';
import { OURS } from './ours.ts';

export type { OtherSymbol, OtherSymbolRules } from './module-types.ts';
export { pricesAt } from './other-symbols/prices.ts';

const none: OtherSymbol = Object.freeze({
  ...{
    info: null,
    bars: Object.freeze([]),
    status: 'loading' as const,
    message: null,
    live: false,
    missing: 'loading' as const,
  },
  ...{ format: String, reload() {}, remove() {} },
});
const rules: OtherRules = {
  ...{ [OURS]: 'other-symbols' as const, none, create: (chart) => new AllSymbols(chart), notes: notesOf },
};

/** What loads other symbols next to the main one, for `loadSymbol` of a chart. */
export const otherSymbols: OtherSymbolRules = rules;
