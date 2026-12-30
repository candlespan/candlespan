// Without imports of Node, because a page of the browser tests loads it too.
import type { StoredScript } from '../../../src/scripts/types.ts';

const inputs = `{
    fast: { type: 'integer', label: 'Fast', default: 10, min: 1, max: 500 },
    slow: { type: 'integer', label: 'Slow', default: 30, min: 2, max: 500 },
    fastColor: { type: 'color', label: 'Fast color', default: '#3b82f6' },
    slowColor: { type: 'color', label: 'Slow color', default: '#e0a030' },
  }`;

const body = `({
  name: 'Two averages',
  inputs: ${inputs},
  plots: { quick: { type: 'line', color: 'fastColor' }, calm: { type: 'line', color: 'slowColor' } },
  history: 'all',
  start({ fast, slow }) {
    const quick = ema(fast), calm = ema(slow)
    return (bar) => ({ quick: quick(bar.close), calm: calm(bar.close) })
  },
})
`;

/** "Two averages" as a storage has it, of the trader and never changed since version 3. */
export function stored(changes?: Partial<StoredScript>): StoredScript {
  return {
    id: 'script:4f1c',
    version: 3,
    versionId: 'v3',
    basedOn: 'v2',
    name: 'Two averages',
    source: `import { script, ema } from '@candlespan/scripts/sdk'\nexport default script${body}`,
    program: {
      format: 1,
      version: 3,
      code: `const { script, ema } = require('@candlespan/scripts/sdk')\nexports.default = script${body}`,
      definition: {
        inputs: {
          fast: { type: 'integer', label: 'Fast', default: 10, min: 1, max: 500 },
          slow: { type: 'integer', label: 'Slow', default: 30, min: 2, max: 500 },
          fastColor: { type: 'color', label: 'Fast color', default: '#3b82f6' },
          slowColor: { type: 'color', label: 'Slow color', default: '#e0a030' },
        },
        pane: 'main',
        plots: { quick: { type: 'line', color: 'fastColor' }, calm: { type: 'line', color: 'slowColor' } },
        history: 'all',
      },
    },
    ...changes,
  };
}
