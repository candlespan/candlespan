import { texts } from './texts.ts';

/** What a trader reads when this browser has not stored something. */
export const refusalOf = (cause: unknown) => ({
  refused: { text: (cause as DOMException | null)?.name === 'QuotaExceededError' ? texts.full : texts.closed },
});
