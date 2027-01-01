/** Why a text is no price. English, and translated with these values. */
export interface PriceReason {
  readonly text: string;
  readonly values?: Readonly<Record<string, string | number>> | undefined;
}

/** Translated by whoever shows them. */
export const texts = {
  notNumber: 'Not a number',
  twoReadings: 'Can be read as {one} or {other}',
};

/** The signs of a language. We write and read digits from 0 to 9 only, and a point where it has another sign than both. */
function signsOf(locale: string | undefined): { decimal: '.' | ','; group: string } {
  const parts = new Intl.NumberFormat(locale).formatToParts(-1234567.5);
  const sign = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return { decimal: sign('decimal') === ',' ? ',' : '.', group: sign('group') };
}

/**
 * A typed number with the usual signs: a Japanese keyboard writes wide ones, and a language can have a minus of its own.
 * Not all of NFKC, which would also make 52 of "5²".
 */
export const plainSigns = (typed: string): string =>
  typed.replace(/[０-９．，－％]/g, (sign) => sign.normalize('NFKC')).replaceAll('−', '-');

/** How a price stands in a field: without groups, so that `readPrice` can always read it again. */
export const typedPrice = (price: number, decimals: number, locale: string | undefined): string =>
  price.toFixed(decimals).replace('.', signsOf(locale).decimal);

/**
 * What a trader has typed. One point or comma is the decimal sign, whatever the language is, because the keys of a phone
 * follow its region. Nothing is guessed: a wrong price can cost money.
 */
export function readPrice(
  text: string,
  locale: string | undefined,
): { readonly price: number } | { readonly reason: PriceReason } {
  const typed = plainSigns(text).trim();
  const price = Number(typed.replace(',', '.'));
  if (!/^-?(\d+[.,]?\d*|[.,]\d+)$/.test(typed) || !Number.isFinite(price)) {
    return { reason: { text: texts.notNumber } };
  }
  const { decimal, group } = signsOf(locale);
  const [, sign] = /^-?[1-9]\d{0,2}([.,])\d{3}$/.exec(typed) ?? [];
  if (sign === undefined || sign !== group) {
    return { price: price + 0 }; // no -0
  }
  return { reason: { text: texts.twoReadings, values: { one: typed.replace(sign, decimal), other: typed } } };
}
