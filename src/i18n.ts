import type { ChartModule } from './module-types.ts';
import type { Language } from './types.ts';

export type { ChartModule } from './module-types.ts';
export type { Language } from './types.ts';

const OWN = ['locale', 'texts'];

function check(language: Language): void {
  if (typeof language !== 'object' || language === null) {
    throw new TypeError('language: has to be an object');
  }
  // The page can have fields of its own in it, such as a name for its list. `text` in place of `texts` would show English.
  const typo = Object.keys(language).find(
    (key) => !OWN.includes(key) && OWN.some((own) => own.startsWith(key) || key.startsWith(own)),
  );
  if (typo !== undefined) {
    throw new TypeError(`language: unknown field "${typo}"`);
  }
  Intl.getCanonicalLocales(language.locale);
}

/**
 * Gives a chart these texts, and numbers and dates as they are written there. `more` are the texts of other packages in the same language,
 * and your own: of a text that several have, the last one counts. Of several modules `language` in the list the last one counts. Throws a
 * `TypeError` for what is no object and for a field that is nearly one of ours, and a `RangeError` for a malformed locale.
 */
export function language(first: Language, ...more: readonly Language[]): ChartModule {
  for (const each of [first, ...more]) {
    check(each);
  }
  const all = more.length
    ? { ...first, texts: Object.assign({}, ...[first, ...more].map(({ texts }) => texts)) as Language['texts'] }
    : first;
  return { name: 'language', attach: ({ setLanguage }) => setLanguage(all) };
}
