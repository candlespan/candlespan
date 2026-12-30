// Compiles a script and runs it over bars, in Node. Nothing keeps it away from your computer here, so only run scripts that you trust.
import { readFileSync } from 'node:fs';
import { runWithoutSandbox, type Program, type ScriptRunAnswer } from '@candlespan/scripts/run';
import { transform } from 'sucrase';
import { barsOf, interval, symbol } from './market.ts';

export interface Tried {
  readonly source: string;
  readonly program: Pick<Program, 'format' | 'code'>;
  readonly answer: Extract<ScriptRunAnswer, { type: 'values' }>;
}

/** Throws with file and line in front of what is wrong. */
export function tryScript(file: string, csv: string, inputs: Record<string, number> = {}): Tried {
  const source = readFileSync(file, 'utf8');
  const program = { format: 1, code: compiled(file, source) } as const;
  const answer = runWithoutSandbox(program, { symbol, interval, bars: barsOf(csv), inputs });
  if (answer.type === 'problem') throw new Error(`${file}:${answer.line ?? 1} ${answer.problem.text}`);
  return { source, program, answer };
}

/** JavaScript with the same lines. The page of a broker calls it with the same options. */
function compiled(file: string, source: string): string {
  try {
    return transform(source, { transforms: ['typescript', 'imports'], disableESTransforms: true }).code;
  } catch (error) {
    const { message } = error as Error;
    const [, line, column] = /\((\d+):(\d+)\)$/.exec(message) ?? [undefined, 1, 1];
    throw new Error(`${file}:${line}:${column} ${message}`);
  }
}
