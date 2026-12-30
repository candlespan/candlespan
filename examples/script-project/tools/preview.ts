// The page of `npm run dev`: a chart with the bars of bars.csv and the scripts of the folder. They run where they run for a trader.
import { createChart, type Datafeed } from '@candlespan/core';
import { indicators } from '@candlespan/indicators';
import { scripts, type ScriptId, type StoredScript } from '@candlespan/scripts';
import { localSaved } from '@candlespan/core/storage';
import csv from '../bars.csv?raw';
import { barsOf, interval, symbol } from './market.ts';
import type { ScriptFile, ScriptReport } from './preview-messages.ts';

const bars = barsOf(csv);
const datafeed: Datafeed = {
  resolveSymbol: async () => symbol,
  getBars: async ({ before }) => (before === undefined ? bars : []),
  subscribeBars: () => () => {},
};

const files: ScriptFile[] = await (await fetch('/scripts.json')).json();
const idOf = (file: string): ScriptId => `script:${file.replace(/\.ts$/, '')}`;
const fileOf = (id: ScriptId) => `${id.slice('script:'.length)}.ts`;

/** Each begins without a program, and gets one when it is tried below. */
const stored = new Map<ScriptId, StoredScript>();
for (const { file } of files) {
  const id = idOf(file);
  stored.set(id, { id, version: 1, versionId: file, basedOn: null, name: file, source: '', program: null });
}

const own = scripts({
  sandbox: '/sandbox.html',
  // The texts are your files.
  unsent: null,
  storage: {
    load: async () => [...stored.values()],
    save: async (script) => {
      stored.set(script.id, script);
      return 'done';
    },
  },
  // Also a mistake that only shows with other inputs than the defaults.
  onScriptError: ({ id, line, text }) =>
    report({ file: fileOf(id), name: '', problems: [{ line, column: null, text }] }),
});

// What you set on this page is there again after a reload.
const { saved, save } = localSaved('me', 'preview');
const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: symbol.id,
  interval,
  datafeed,
  modules: [indicators({ available: [own] })],
  saved,
  onSave: save,
});

/** True if it works. */
async function tryFile({ file, source }: ScriptFile): Promise<boolean> {
  const id = idOf(file);
  own.write(id, source);
  const result = await own.save(id, { symbol, interval, complete: true, bars });
  if (result.type !== 'saved') return false;
  const problems = result.problems.map(({ line, column, text, values = {} }) => ({
    line,
    column,
    text: text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name])),
  }));
  report({ file, name: result.script.name, problems });
  // Somebody who is here for the first time sees a script at once.
  if (!problems.length && !chart.modules.indicators?.active.length) show(id);
  return !problems.length;
}

/** Puts it on the chart, unless it is there already. */
function show(id: ScriptId): void {
  const api = chart.modules.indicators;
  if (api && !api.active.some((each) => each.id === id)) api.add({ id });
}

/** Tells the terminal, and shows it below the chart. */
function report(said: ScriptReport): void {
  import.meta.hot?.send('script:tried', said);
  const { file, name, problems } = said;
  const list = document.querySelector('#files')!;
  const line = list.querySelector<HTMLElement>(`[data-file="${CSS.escape(file)}"]`) ?? document.createElement('li');
  line.dataset.file = file;
  line.dataset.ok = String(!problems.length);
  line.textContent = problems.length
    ? problems.map(({ line, text }) => `${file}:${line ?? 1} ${text}`).join('\n')
    : `${file} works: ${name}`;
  list.append(line);
}

// The chart loads the list of scripts, and before that there is nothing to change.
let hasStarted = false;
own.watch(() => {
  if (hasStarted || own.state.status !== 'ready') return;
  hasStarted = true;
  for (const file of files) void tryFile(file);
});
import.meta.hot?.on('script:changed', async (file: ScriptFile) => {
  if (await tryFile(file)) show(idOf(file.file));
});
