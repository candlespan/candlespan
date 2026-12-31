import { language } from '../src/i18n.ts';
import { pl } from '../src/i18n/pl.ts';
import { pl as ofIndicators } from '../src/i18n/pl/indicators.ts';
import { pl as ofScripts } from '../src/i18n/pl/scripts.ts';
import { createChart } from '../src/index.ts';
import { ema, indicators, rsi, sma } from '../src/indicators.ts';
import { scripts, type ScriptId, type ScriptStorage } from '../src/scripts.ts';
import { scriptEditor } from '../src/scripts/editor.ts';
import { copyScripts, localSaved, localScripts } from '../src/storage.ts';
import { dark, light, theme } from '../src/theme.ts';
import { createMarket } from './made-up-market.ts';
import { madeUpScripts, waysOut } from './made-up-scripts.ts';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const [themeSelect, languageSelect, symbolSelect, runsSelect] = ['theme', 'language', 'symbol', 'runs'].map((id) =>
  element<HTMLSelectElement>(id),
) as [HTMLSelectElement, HTMLSelectElement, HTMLSelectElement, HTMLSelectElement];

/** A line on top of a list of the page. Its text can come from a trader, so it is never read as HTML. */
function note(list: 'support' | 'wrong', text: string): void {
  const line = document.createElement('li');
  line.textContent = `${new Date().toLocaleTimeString('en-GB')} ${text}`;
  element(list).prepend(line);
}

const market = createMarket({ seed: 7, start: 100 });
const blocked = new Set<ScriptId>();
const runs = () => runsSelect.value as 'price' | 'close';

const here = localScripts('example');
/** With "?server" a broker has a storage of its own since today. Here a second place in this browser plays that server. */
const place: ScriptStorage =
  location.search === '?server'
    ? copyScripts('example', { ...localScripts('a made-up server').storage, onlyHere: false })
    : here.storage;
const isOurs = (version: string | null) => madeUpScripts.some(({ versionId }) => versionId === version);
/** The scripts of this trader, and ours, each until somebody has changed it here. */
const storage: ScriptStorage = {
  ...place,
  async load(signal) {
    const list = await place.load(signal);
    const own = 'refused' in list ? [] : list;
    const all = [...madeUpScripts.filter(({ id }) => !own.some((each) => each.id === id)), ...own];
    return 'refused' in list ? { ...list, scripts: all } : all;
  },
  save(script) {
    // That place has never stored the one that this is based on.
    return place.save(isOurs(script.basedOn) ? { ...script, basedOn: null } : script);
  },
  async remove(id, versionId) {
    return isOurs(versionId) ? { refused: { text: 'It comes with this page' } } : place.remove!(id, versionId);
  },
};

/** One for the whole page, whatever the number of its charts. */
const createScripts = (sandbox: string) =>
  scripts({
    sandbox,
    blocked: [...blocked],
    runs: runs(),
    storage,
    unsent: here.unsent,
    crashNote: here.crashNote,
    onScriptError: ({ id, line, text }) => note('support', `${id}${line === null ? '' : `, line ${line}`}: ${text}`),
    onError: ({ message }) => note('wrong', message),
  });

const looks = { dark: theme(dark), light: theme(light) };
const languages = { en: language({ locale: 'en' }), pl: language(pl, ofIndicators, ofScripts) };

function createPage(sandbox: string) {
  const mine = createScripts(sandbox);
  const { saved, save } = localSaved('example', 'scripts');
  // Made once: with another object the chart would begin again with `initial`.
  const studies = indicators({
    available: [sma, ema, rsi, mine],
    initial: [{ id: 'sma' }, { id: 'script:averages' }],
  });
  const editor = scriptEditor({ scripts: mine, monaco: '/candlespan-monaco/index.html' });
  const modules = () =>
    [
      looks[themeSelect.value as 'dark' | 'light'],
      languages[languageSelect.value as 'en' | 'pl'],
      studies,
      editor,
    ] as const;
  const chart = createChart(element('chart'), {
    symbol: symbolSelect.value,
    interval: '5s',
    datafeed: market.datafeed,
    modules: modules(),
    saved,
    onSave: save,
    onError: ({ code, message }) => note('wrong', `${code}: ${message}`),
  });
  return {
    mine,
    chart,
    showLook() {
      document.documentElement.dataset.theme = themeSelect.value;
      chart.update({ modules: modules() });
    },
    destroy() {
      chart.destroy();
      mine.destroy();
    },
  };
}
let page = createPage('/sandbox.html');

themeSelect.addEventListener('change', () => page.showLook());
languageSelect.addEventListener('change', () => page.showLook());
symbolSelect.addEventListener('change', () => page.chart.update({ symbol: symbolSelect.value }));
runsSelect.addEventListener('change', () => page.mine.update({ runs: runs() }));

/** A button that stays pressed. Returns whether it is now. */
function turn(button: HTMLElement): boolean {
  const isOn = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(isOn));
  return isOn;
}
element('stop').addEventListener('click', ({ currentTarget }) =>
  turn(currentTarget as HTMLElement) ? market.stop() : market.go(),
);
element('sandbox').addEventListener('click', ({ currentTarget }) => {
  page.destroy();
  // No server has it there. The library waits 10 seconds for it.
  page = createPage(turn(currentTarget as HTMLElement) ? '/sandbox-is-away.html' : '/sandbox.html');
  page.mine.watch(showList);
});

// For an app that shows this page: its Back key calls it, and leaves the page after false.
Object.assign(window, { onBackKey: () => page.chart.closeTop() });

element('new').addEventListener('click', () => page.chart.modules.scriptEditor?.open());

function rowOf(id: ScriptId, name: string, source: string | null): HTMLElement {
  const row = document.createElement('li');
  const head = Object.assign(document.createElement('div'), { className: 'controls' });
  const press = (label: string, on: (button: HTMLButtonElement) => void) => {
    const button = Object.assign(document.createElement('button'), {
      type: 'button',
      textContent: label,
      ariaLabel: `${label} ${name}`,
    });
    button.addEventListener('click', () => on(button));
    return button;
  };
  const buttons = Object.assign(document.createElement('span'), { className: 'buttons' });
  const labelOf = () => (blocked.has(id) ? 'Allow' : 'Block');
  buttons.append(press('Edit', () => page.chart.modules.scriptEditor?.open(id)));
  buttons.append(
    press(labelOf(), (button) => {
      if (!blocked.delete(id)) {
        blocked.add(id);
      }
      button.textContent = labelOf();
      button.ariaLabel = `${labelOf()} ${name}`;
      page.mine.update({ blocked: [...blocked] });
    }),
  );
  head.append(name, buttons);
  row.append(head);
  if (id === 'script:ways') {
    row.append(
      Object.assign(document.createElement('p'), {
        textContent: `Tries one of these with each bar: ${Object.keys(waysOut).join('; ')}.`,
      }),
    );
  }
  const details = document.createElement('details');
  const code = Object.assign(document.createElement('pre'), { textContent: source });
  details.append(Object.assign(document.createElement('summary'), { textContent: 'Source' }), code);
  row.append(details);
  return row;
}

let listed = '';
function showList(): void {
  const { scripts, unsaved } = page.mine.state;
  const others = (Object.keys(unsaved) as ScriptId[]).filter((id) => !scripts.some((each) => each.id === id));
  const now = JSON.stringify([scripts.map(({ versionId }) => versionId), others]);
  // A new list would close what is open in it.
  if (now === listed) {
    return;
  }
  listed = now;
  element('scripts').replaceChildren(
    ...scripts.map(({ id, name, source }) => rowOf(id, name, source)),
    ...others.map((id) => rowOf(id, 'New script, not saved', null)),
  );
}
page.mine.watch(showList);
// A reload may restore what was chosen in the controls.
page.showLook();
