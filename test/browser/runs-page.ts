import { systemClock } from '../../src/clock.ts';
import { openFrame } from '../../src/scripts/frame.ts';
import { Runs, type SandboxStatus } from '../../src/scripts/runs.ts';
import type { ScriptAnswer, ScriptId, ScriptText } from '../../src/scripts/types.ts';
import type { Bar, SymbolInfo } from '../../src/types.ts';

const symbol: SymbolInfo = {
  id: 'ACME',
  name: 'ACME',
  tickSize: 0.01,
  timezone: 'America/New_York',
  intervals: ['1m'],
};

/** The real clock, iframe and Workers. `limit` in milliseconds for one run. */
export function createRuns(
  url: string,
  { limit = 1000, visible = () => true }: { limit?: number; visible?: () => boolean } = {},
) {
  const errors: string[] = [];
  const statuses: SandboxStatus[] = [];
  const runs = new Runs(url, {
    clock: systemClock,
    visible,
    limit: () => limit,
    openFrame,
    channel: () => new MessageChannel(),
    changed: (status) => void statuses.push(status),
    report: ({ message }) => void errors.push(message),
  });
  return {
    runs,
    errors,
    statuses,
    /** What the script `name` says about these bars. An answer that is an error is its text. */
    ask(
      name: string,
      text: string | ScriptText,
      bars: readonly Bar[],
      more: { pressed?: true; inputs?: Record<string, number>; signal?: AbortSignal } = {},
    ) {
      const { signal = new AbortController().signal, inputs = {}, pressed } = more;
      const id: ScriptId = `script:${name}`;
      const request = {
        id,
        version: 1,
        bars,
        symbol,
        interval: '1m',
        complete: true,
        inputs,
        ...(pressed && { pressed }),
      } as const;
      return runs
        .run(request, typeof text === 'string' ? { code: text } : text, signal)
        .catch((error: unknown): ScriptAnswer | string => String(error));
    },
  };
}
