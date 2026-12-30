import type { LegendRow, OtherSymbol, OtherSymbolRules } from './module-types.ts';
import type { Language } from './types.ts';

/** What `OtherSymbolRules` can do for an indicator, which has no layer with `other`. */
export interface BarsRules extends OtherSymbolRules {
  /** What is wrong with a symbol or still on its way. Nothing while all is as it should be. */
  notes(
    symbol: Pick<OtherSymbol, 'status' | 'message' | 'live'>,
    missing: OtherSymbol['missing'],
    language: Language,
  ): readonly NonNullable<LegendRow['note']>[];
}
