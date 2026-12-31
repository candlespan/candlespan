import { bars, candles, chartType, line } from '../../src/chart-types.ts';
import { compare } from '../../src/compare.ts';
import { fromRow } from '../../src/controls/popup.ts';
import { openValueForm } from '../../src/controls/value-form.ts';
import { drawings, trendLine } from '../../src/drawings.ts';
import { createChart } from '../../src/index.ts';
import { indicators, macd, sma } from '../../src/indicators.ts';
import { chartSettings } from '../../src/menus/chart-settings.ts';
import { intervalMenu } from '../../src/menus/interval-menu.ts';
import type { AnyModule, ChartModule } from '../../src/module-types.ts';
import { priceScale } from '../../src/scales.ts';
import { scripts } from '../../src/scripts.ts';
import { scriptEditor, type ScriptEditorApi } from '../../src/scripts/editor.ts';
import { localSaved } from '../../src/storage.ts';
import { symbolSearch } from '../../src/symbol-search.ts';
import { generateBars } from '../helpers/bars.ts';
import { FakeDatafeed } from '../helpers/fake-datafeed.ts';
import { FOUND } from '../helpers/found.ts';
import { stored } from '../helpers/scripts/stored.ts';

// The policy forbids an inline <script>, so the page reports through data attributes.
const violations: string[] = [];
document.addEventListener('securitypolicyviolation', (event) => {
  violations.push(event.violatedDirective);
  document.body.dataset.violations = violations.join();
});

const box = document.createElement('div');
Object.assign(box.style, { width: '800px', height: '500px' });
if (location.search === '?editor') {
  box.style.width = '1200px'; // Monaco takes at least 420 px, and the editor has half of the width.
}
document.body.append(box);
const feed = new FakeDatafeed();
feed.pages = [generateBars(120)];
const storage = { load: async () => [stored()], save: async () => 'done' as const };
const mine = scripts({ sandbox: '/sandbox.html', storage, unsent: null });
const editor = scriptEditor({ scripts: mine, monaco: '/candlespan-monaco/index.html' });
const modules = [
  symbolSearch({ search: async () => FOUND, delay: 0 }),
  compare({ search: async () => FOUND, initial: [{ symbol: 'SPX' }] }),
  chartType({ available: [candles, bars, line], initial: 'line' }),
  priceScale({ initial: { scale: 'logarithmic' } }),
  drawings({ available: [trendLine] }),
  chartSettings(),
  intervalMenu(),
  indicators({
    available: [sma, macd, mine],
    initial: [...([{ id: 'sma' }, { id: 'macd' }] as const), { id: 'script:4f1c' }],
  }),
];
/** With an open form that takes nothing. */
const form: ChartModule = {
  name: 'form',
  attach(chart) {
    const host = document.createElement('div');
    chart.addElement('top', host);
    openValueForm(
      host,
      fromRow(264, '0px'),
      { title: 'Day', take: 'Set', start: '', attributes: { type: 'date' } },
      { take: () => 'No', close() {} },
    );
  },
};
const lists: Record<string, AnyModule[]> = { '?modules': modules, '?form': [form] };
lists['?editor'] = [modules.at(-1)!, editor];
const { saved, save, moved } = localSaved('ann', 'main');
export const chart = createChart(box, {
  symbol: 'AAPL',
  interval: '1m',
  datafeed: feed,
  modules: lists[location.search] ?? [],
  saved,
  onSave: save,
  onChange: moved,
});

if (location.search === '?editor') {
  const { scriptEditor: api } = chart.modules as unknown as { scriptEditor: ScriptEditorApi };
  const heard: string[] = [];
  api.watch(() => {
    const now = api.now === null ? 'none' : api.now === 'script:4f1c' ? 'stored' : 'new';
    heard.push(`${api.isOpen ? 'open' : 'closed'}: ${now}`);
    document.body.dataset.editor = heard.join(', ');
  });
  api.open();
}

function check(): void {
  const canvas = box.querySelector('canvas')!;
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width || 1, canvas.height || 1);
  // More than one color means something besides the background was drawn.
  if (data.some((value, i) => value !== data[i % 4])) {
    document.body.dataset.drawn = 'true';
  } else {
    setTimeout(check, 50);
  }
}
check();
