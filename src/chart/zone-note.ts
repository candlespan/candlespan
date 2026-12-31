/**
 * The word in the legend when the clock of the chart is another one than that of the page, else null. `exchange`: that of
 * the symbol, undefined until it is known. It is a name and no text, so nobody translates it.
 */
export function zoneNote(
  page: string | undefined,
  shown: string | undefined,
  exchange: string | undefined,
): string | null {
  const [expected, zone] = [page ?? exchange, shown ?? exchange];
  if (!expected || !zone || expected === zone) {
    return null;
  }
  // The sign in "Etc/GMT+5" is the wrong way round, which only the whole name says.
  return zone.startsWith('Etc/') ? zone : zone.split('/').at(-1)!.replaceAll('_', ' ');
}
