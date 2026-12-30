import { pl as chart } from '../../src/i18n/pl.ts';
import { pl as indicators } from '../../src/i18n/pl/indicators.ts';
import { pl as scripts } from '../../src/i18n/pl/scripts.ts';
import type { Language } from '../../src/types.ts';

/** The texts of all packages, as a page has them that uses all. */
export const pl: Language = {
  ...chart,
  texts: {
    ...{ ...chart.texts, ...indicators.texts },
    ...scripts.texts,
  },
};
