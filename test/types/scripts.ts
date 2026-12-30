// Checked by `npm run check` and never run: every @ts-expect-error has to be an error, and nothing else may be one.
import { createChart, type Datafeed } from '../../src/index.ts';
import { indicators, sma } from '../../src/indicators.ts';
import { scripts, type ReadStorage, type ScriptId, type ScriptStorage } from '../../src/scripts.ts';

declare const load: ReadStorage['load'];
declare const save: ScriptStorage['save'];
const sandbox = '/sandbox.html';

const mine = scripts({ sandbox, storage: { load } });
scripts({
  sandbox,
  storage: { load },
  blocked: ['script:1'],
  limits: { run: 500 },
  runs: 'close',
  title: 'Mine',
  onScriptError: ({ id }) => id satisfies ScriptId,
});
mine.update({ blocked: 'all' });
mine.state.sandbox satisfies string;

// @ts-expect-error nobody knows where the file is
scripts({ storage: { load } });
// @ts-expect-error nobody knows the scripts
scripts({ sandbox });
// @ts-expect-error a server that runs scripts comes later
scripts({ sandbox, storage: { load }, run: () => Promise.resolve() });
scripts({ sandbox, storage: { load, save }, unsent: null });
// @ts-expect-error what is written has to be stored
scripts({ sandbox, storage: { load }, unsent: null });
// @ts-expect-error the answer of the server was forgotten, and a text of another device would be lost
scripts({ sandbox, storage: { load, save: async () => {} }, unsent: null });
// @ts-expect-error an id begins with "script:"
scripts({ sandbox, storage: { load }, blocked: ['1'] });
// @ts-expect-error it stays where it is
mine.update({ sandbox });

// Next to an indicator of ours: its inputs keep their types, and those of a script are not known.
declare const datafeed: Datafeed;
const module = indicators({
  available: [sma, mine],
  initial: [{ id: 'script:4f1c' }, { id: 'sma', inputs: { length: 5 } }],
});
const { add } = createChart(document.body, { symbol: 'ACME', interval: '1m', datafeed, modules: [module] }).modules
  .indicators!;
add({ id: 'script:4f1c', inputs: { length: 7 } });
add({ id: 'sma', inputs: { length: 7 } });
// @ts-expect-error neither an indicator nor a script
add({ id: 'smaa' });
