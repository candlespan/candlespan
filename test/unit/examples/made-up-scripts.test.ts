import { expect, test } from 'vitest';
import { madeUpScripts } from '../../../examples/made-up-scripts.ts';
import { CrashNote } from '../../../src/scripts/crash-note.ts';
import { studyOf } from '../../../src/scripts/study.ts';
import type { Program, StoredScript } from '../../../src/scripts/types.ts';
import { generateBars } from '../../helpers/bars.ts';
import { RealRunner } from '../../helpers/scripts/real-runner.ts';

const symbol = { id: 'A1', name: 'ACME', tickSize: 0.01, timezone: 'UTC', intervals: [] };

// Else a chart shows no value of it. "Endless loop" would never end without a sandbox.
test.each(madeUpScripts.filter(({ id }) => id !== 'script:endless').map((script) => [script.name, script] as const))(
  '%s: what is stored is what the text says',
  async (_, script) => {
    const study = studyOf(
      script as StoredScript & { readonly program: Program },
      { lag: 1, bars: 50_000, runs: 'price', blocked: false },
      { runner: new RealRunner(), crashNote: new CrashNote(undefined, () => {}), isBlocked: () => false, tell() {} },
    );
    const answer = await study.run(
      { bars: generateBars(50), inputs: { fast: 10, slow: 30 }, complete: true, symbol, interval: '1h' },
      new AbortController().signal,
    );
    if (script.id === 'script:mistake') {
      expect(answer).toMatchObject({ type: 'problem', line: 8 });
    } else {
      expect(answer).toMatchObject({ type: 'values' });
    }
  },
);
