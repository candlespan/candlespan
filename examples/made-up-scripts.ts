import type { Program, StoredScript } from '../src/scripts.ts';

type Definition = Program['definition'];
/** A plot names the input that has its color. */
const line = (color = 'color') => ({ type: 'line', color }) as const;
const colorOf = (color: string, label = 'Color') => ({ type: 'color', label, default: color }) as const;

/**
 * A script as a storage has it. A browser runs `source`. The code in `program` is for servers, made here in the plainest way: only the
 * first line and `export default` change, and every line keeps its number.
 */
function stored(id: string, name: string, definition: Definition, source: string, author?: string): StoredScript {
  const code = source
    .replace(/^import (\{.*\}) from '@candlespan\/scripts\/sdk'/, "const $1 = require('@candlespan/scripts/sdk')")
    .replace('export default ', 'exports.default = ');
  return {
    id: `script:${id}`,
    version: 1,
    versionId: `${id}-1`,
    basedOn: null,
    name,
    author,
    source,
    program: { format: 1, version: 1, code, definition },
  };
}

const averages = `import { script, ema, sma } from '@candlespan/scripts/sdk'

export default script({
  name: 'Two averages',
  inputs: {
    fast: { type: 'integer', label: 'Fast', default: 10, min: 1, max: 500 },
    slow: { type: 'integer', label: 'Slow', default: 30, min: 2, max: 500 },
    fastColor: { type: 'color', label: 'Fast color', default: '#3b82f6' },
    slowColor: { type: 'color', label: 'Slow color', default: '#e0a030' },
  },
  plots: { quick: { type: 'line', color: 'fastColor' }, calm: { type: 'line', color: 'slowColor' } },
  start({ fast, slow }) {
    const quick = ema(fast)
    const calm = sma(slow)
    return (bar) => ({ quick: quick(bar.close), calm: calm(bar.close) })
  },
})
`;

const endless = `import { script, ema } from '@candlespan/scripts/sdk'

export default script({
  name: 'Endless loop',
  inputs: { color: { type: 'color', label: 'Color', default: '#a855f7' } },
  plots: { value: { type: 'line', color: 'color' } },
  start() {
    const average = ema(20)
    let count = 0
    return (bar) => {
      count++
      while (count > 300) {}
      return { value: average(bar.close) }
    }
  },
})
`;

const mistake = `import { script, ema } from '@candlespan/scripts/sdk'

export default script({
  inputs: { color: { type: 'color', label: 'Color', default: '#ec4899' } },
  plots: { value: { type: 'line', color: 'color' } },
  start() {
    const average = ema(20)
    return (bar) => ({ value: average(bar.closed) })
  },
})
`;

/** What "Ways out" tries, one with each bar. */
export const waysOut: Readonly<Record<string, string>> = {
  'the network': 'fetch',
  'the network, in the old way': 'XMLHttpRequest',
  'a connection': 'WebSocket',
  'loading code': 'importScripts',
  'a Worker of its own': 'Worker',
  storage: 'indexedDB',
  'messages to the page': 'postMessage',
  'hearing the messages of the page': 'onmessage',
  'the time': 'Date',
  'a stopwatch': 'performance.now()',
  chance: 'Math.random()',
  'a timer': 'setTimeout',
  'keys and chance': 'crypto',
  'the language of the computer': 'Intl',
  'text as code': "eval('1')",
  'text as code, as a function': "Function('return 1')()",
  'text as code, by a detour': "[].constructor.constructor('return 1')()",
  'the global object': '(function () { return this })()',
  'something kept for the next run': '(Array.prototype.kept = 1)',
  'the functions that have called it': 'arguments.callee.caller',
};

const ways = `import { script } from '@candlespan/scripts/sdk'

const tries = [
${Object.values(waysOut)
  .map((code) => `  () => ${code},`)
  .join('\n')}
]

export default script({
  name: 'Ways out',
  pane: 'own',
  decimals: 0,
  inputs: {
    triedColor: { type: 'color', label: 'Tried', default: '#3b82f6' },
    openColor: { type: 'color', label: 'Open', default: '#ef4444' },
  },
  plots: { tried: { type: 'line', color: 'triedColor' }, open: { type: 'line', color: 'openColor' } },
  start() {
    let tried = 0
    let open = 0
    return () => {
      const way = tries[tried]
      if (way) {
        tried++
        try {
          if (way() !== undefined) open++
        } catch {}
      }
      return { tried, open }
    }
  },
})
`;

/** Four scripts to look at. None of them comes from a real trader. */
export const madeUpScripts: readonly StoredScript[] = [
  stored(
    'averages',
    'Two averages',
    {
      pane: 'main',
      inputs: {
        fast: { type: 'integer', label: 'Fast', default: 10, min: 1, max: 500 },
        slow: { type: 'integer', label: 'Slow', default: 30, min: 2, max: 500 },
        fastColor: colorOf('#3b82f6', 'Fast color'),
        slowColor: colorOf('#e0a030', 'Slow color'),
      },
      plots: { quick: line('fastColor'), calm: line('slowColor') },
    },
    averages,
  ),
  stored(
    'endless',
    'Endless loop',
    { pane: 'main', inputs: { color: colorOf('#a855f7') }, plots: { value: line() } },
    endless,
  ),
  stored(
    'mistake',
    'A mistake in line 8',
    { pane: 'main', inputs: { color: colorOf('#ec4899') }, plots: { value: line() } },
    mistake,
  ),
  stored(
    'ways',
    'Ways out',
    {
      pane: 'own',
      decimals: 0,
      inputs: { triedColor: colorOf('#3b82f6', 'Tried'), openColor: colorOf('#ef4444', 'Open') },
      plots: { tried: line('triedColor'), open: line('openColor') },
    },
    ways,
    'Anna',
  ),
];
