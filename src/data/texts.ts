import type { ChartError, ChartErrorCode } from '../types.ts';

/** What a trader reads about an error whose message is for the developer. */
export const texts = Object.freeze({
  'invalid-data': 'The data could not be read',
  'interval-unavailable': 'Interval not available',
}) satisfies Partial<Record<ChartErrorCode, string>>;

export const textFor = ({ code, message }: ChartError): string =>
  (texts as Partial<Record<ChartErrorCode, string>>)[code] ?? message;
