// Without imports of Node, because a page of the browser tests loads it too.
import { stored } from './stored.ts';
import type { Runner, ScriptId, ScriptRequest, ScriptText } from '../../../src/scripts/types.ts';

export interface FakeRun {
  readonly request: ScriptRequest;
  readonly text: ScriptText;
  readonly signal: AbortSignal;
  answer(answer?: unknown): void;
  fail(reason: unknown): void;
}

/** Answers when the test says so, and as a script with the definition of `stored()` if that is wanted. `answer()` without an argument gives the closes for every plot of `plots`. */
export class FakeRunner implements Runner {
  readonly runs: FakeRun[] = [];
  /** For example 'script:4f1c 3'. */
  readonly stopped: string[] = [];
  /** What the script says about itself, as JSON. */
  definition = JSON.stringify({ name: 'Two averages', ...stored().program!.definition });
  private readonly plots: readonly string[];

  constructor(plots: readonly string[] = ['quick', 'calm']) {
    this.plots = plots;
  }

  run(request: ScriptRequest, text: ScriptText, signal: AbortSignal): Promise<unknown> {
    const closes = () => ({
      type: 'values',
      values: Object.fromEntries(this.plots.map((plot) => [plot, request.bars.map(({ close }) => close)])),
      warmup: 0,
    });
    return new Promise((resolve, reject) => {
      const isAnswer = (answer: unknown): answer is object => (answer as { type?: unknown } | null)?.type === 'values';
      const described = (answer: unknown) =>
        request.describe && isAnswer(answer) ? { definition: this.definition, ...answer } : answer;
      this.runs.push({
        request,
        text,
        signal,
        answer: (answer = closes()) => resolve(described(answer)),
        fail: reject,
      });
    });
  }

  stop(id: ScriptId, version: number): void {
    this.stopped.push(`${id} ${version}`);
  }
}
