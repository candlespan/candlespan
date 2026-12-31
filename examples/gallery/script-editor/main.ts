import { createChart } from '@candlespan/core';
import { customButton } from '@candlespan/core/custom-button';
import { indicators, sma } from '@candlespan/indicators';
import { scripts } from '@candlespan/scripts';
import { scriptEditor } from '@candlespan/scripts/editor';
import { localSaved, localScripts } from '@candlespan/core/storage';
import { createMarket } from '../made-up-market.ts';

// Your id of the trader. Each one has scripts of their own.
const user = 'gallery';

const traderScripts = scripts({
  // Serve this file: node_modules/@candlespan/scripts/dist/sandbox.html. Scripts run in it and nowhere else.
  sandbox: '/sandbox.html',
  // Keeps the scripts in this browser. For your server, give a `storage` with `load` and `save`.
  ...localScripts(user),
});

// Serve node_modules/@candlespan/scripts/dist/monaco from the origin of your page. Without `monaco` the editor is a plain text field.
const editor = scriptEditor({ scripts: traderScripts, monaco: '/candlespan-monaco/index.html' });

// Keeps what is on the chart, so that a script is there again after a reload.
const { saved, save } = localSaved(user, 'script-editor');
const { datafeed } = createMarket({ seed: 7, start: 100 });

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5s',
  datafeed,
  modules: [
    // The menu lists the scripts of the trader below yours.
    indicators({ available: [sma, traderScripts] }),
    customButton({ name: 'openEditor', label: 'Script editor', onPress: openEditor }),
    editor,
  ],
  saved,
  onSave: save,
});

/** Opens the newest script of the trader. Without one it begins a new script with a small example. */
function openEditor(): void {
  const newest = traderScripts.state.scripts.at(-1);
  chart.modules.scriptEditor?.open(newest?.id);
}

// Here it is open from the start. The list of scripts arrives a moment after the chart.
const stopWaiting = traderScripts.watch(() => {
  if (traderScripts.state.status === 'loading') {
    return;
  }
  stopWaiting();
  openEditor();
});
