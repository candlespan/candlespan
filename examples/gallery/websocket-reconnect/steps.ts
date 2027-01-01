import type { MadeUpServer } from './made-up-server.ts';

export type Step = 'disconnect' | 'advance' | 'reconnect' | 'release';

/** What has just happened, in words, and the one button that makes sense now. The closes are those from 10:00 on. */
export function nextStep(
  server: MadeUpServer,
  known: readonly number[],
  shown: readonly number[],
  isLive: boolean,
): { text: string; next?: Step } {
  const last = shown.at(-1);
  const hasMissed = known.length > 1; // the market went on while the connection was lost
  if (!server.isConnected) {
    if (!hasMissed) {
      return {
        next: 'advance',
        text: `The chart keeps its last price, ${last}, and says “Not live”. The market goes on without it. Press “Advance two minutes”.`,
      };
    }
    return {
      next: 'reconnect',
      text: 'Now it is 10:03. The server has three new candles, and 10:00 has closed at another price. The chart knows nothing of it. Press “Reconnect”.',
    };
  }
  if (!hasMissed) {
    return last && isLive
      ? {
          next: 'disconnect',
          text: `A live chart. The candle of 10:00 is still open, and its price is ${last} now. Press “Disconnect”.`,
        }
      : { text: 'The chart loads.' };
  }
  if (isLive && String(shown) === String(known)) {
    return {
      text: `Repaired. From 10:00 on the chart has ${shown.join(', ')}. The missed candles are there, and the newest price has won over the older one in the history. Try the other button too, or “Reset”.`,
    };
  }

  const hasNewest = shown.length > 1;
  if (server.release) {
    const about = hasNewest
      ? `The price is ${last}, but the candles before it are still wrong, so the chart says “Not live”. Now the history works again, and its answer is on its way.`
      : `The connection is open again, but the chart is still wrong. The history is on its way with ${server.answer?.bars.at(-1)?.close} for 10:03, and a live bar has said ${known.at(-1)} since. Which one wins?`;
    return { next: 'release', text: `${about} Press “Release history”, or wait 20 seconds.` };
  }
  if (hasNewest) {
    return {
      text: `Three requests have failed. So the chart shows the new price, ${last}, although candles are missing before it. It stays “Not live” and asks again after 4 seconds.`,
    };
  }
  return {
    text: 'The connection is open again, but the request for history fails. The chart waits a second or two and asks again.',
  };
}
