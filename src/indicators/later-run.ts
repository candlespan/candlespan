import type { Clock } from '../clock.ts';
import { checkAnswer, type Checked } from './answer.ts';
import type { LaterIndicator, LaterRequest } from './later.ts';
import type { MarkTexts } from './mark-texts.ts';

/** `refused`: an answer came, and `checkAnswer` did not take it. */
export type RunEnd = { readonly answer: Checked } | { readonly failure: unknown; readonly refused: boolean };

const LONGEST = 60; // seconds

async function endOf(
  study: LaterIndicator,
  request: LaterRequest,
  texts: MarkTexts | undefined,
  signal: AbortSignal,
): Promise<RunEnd> {
  // Read before the call: the study could write into its request.
  const { known = 0, complete } = request;
  const sent = { bars: request.bars.length, known, complete };
  let answer: unknown;
  try {
    answer = await study.run(request, signal);
  } catch (failure) {
    return { failure, refused: false };
  }
  try {
    return { answer: checkAnswer(answer, sent, study, texts) };
  } catch (failure) {
    return { failure, refused: true };
  }
}

/**
 * Calls `run` once, and `done` at most once: never before it has returned, and never after the end that it gives back was called.
 * That end aborts the signal, also when the call is over: a study may have requests open that its answer or failure did not wait for.
 */
export function startRun(
  study: LaterIndicator,
  request: LaterRequest,
  clock: Clock,
  done: (end: RunEnd) => void,
  texts?: MarkTexts,
): () => void {
  const controller = new AbortController();
  let over = false;
  const finish = (end: RunEnd): void => {
    if (over) {
      return;
    }
    over = true;
    stopTimer();
    done(end);
  };
  const stopTimer = clock.after(LONGEST * 1000, () => {
    // First, because who hears of it can end this call.
    controller.abort();
    finish({ failure: new Error(`No answer within ${LONGEST} s`), refused: false });
  });
  void endOf(study, request, texts, controller.signal).then(finish);
  return () => {
    over = true;
    stopTimer();
    controller.abort();
  };
}
