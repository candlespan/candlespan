import { language } from '../src/i18n.ts';
import { pl } from '../src/i18n/pl.ts';
import { pl as ofIndicators } from '../src/i18n/pl/indicators.ts';
import { createChart } from '../src/index.ts';
import { ema, indicators, sma, type ActiveIndicator, type Available } from '../src/indicators.ts';
import { dark, light, theme } from '../src/theme.ts';
import { createMarket } from './made-up-market.ts';
import { madeUpStudy, type ServerAnswer } from './made-up-study.ts';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const chosen = (id: string) => element<HTMLSelectElement>(id).value;

/** A line on top of a list of the page. */
function note(list: 'asked' | 'wrong', text: string): void {
  const line = document.createElement('li');
  line.textContent = `${new Date().toLocaleTimeString('en-GB')} ${text}`;
  element(list).prepend(line);
}

let saved: readonly ActiveIndicator[] = [
  { id: 'sma' },
  { id: 'flow', inputs: { length: 14 } },
  { id: 'flow', inputs: { length: 50, color: '#e0a030' } },
  { id: 'vwap', inputs: { session: 'us' } },
];
function save(list: readonly ActiveIndicator[]): void {
  saved = list;
  element('saved').textContent = list.map((each) => JSON.stringify(each)).join('\n');
}
save(saved);

const market = createMarket({ seed: 7, start: 100 });
const looks = { dark: theme(dark), light: theme(light) };
const languages = { en: language({ locale: 'en' }), pl: language(pl, ofIndicators) };

function createPage() {
  // The server decides with each call how it answers.
  const flow = madeUpStudy(
    chosen('runs') as 'close' | 'price',
    () => chosen('answers') as ServerAnswer,
    (line) => note('asked', line),
  );
  // Made once: with another object the chart would begin again with `initial`.
  const studies = indicators<Available>({ available: [sma, ema, flow], initial: saved, onChange: save });
  const modules = () => [
    looks[chosen('theme') as 'dark' | 'light'],
    languages[chosen('language') as 'en' | 'pl'],
    studies,
  ];
  const chart = createChart(element('chart'), {
    symbol: chosen('symbol'),
    interval: '5s',
    datafeed: market.datafeed,
    modules: modules(),
    onError: ({ code, message }) => note('wrong', `${code}: ${message}`),
  });
  return {
    chart,
    showLook() {
      document.documentElement.dataset.theme = chosen('theme');
      chart.update({ modules: modules() });
    },
  };
}
let page = createPage();

for (const id of ['theme', 'language']) {
  element(id).addEventListener('change', () => page.showLook());
}
element('symbol').addEventListener('change', () => page.chart.update({ symbol: chosen('symbol') }));
// What is on a chart keeps its study, so another way to ask takes another chart.
element('runs').addEventListener('change', () => {
  page.chart.destroy();
  page = createPage();
});
element('stop').addEventListener('click', ({ currentTarget }) => {
  const button = currentTarget as HTMLElement;
  const isStopped = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(isStopped));
  if (isStopped) {
    market.stop();
  } else {
    market.go();
  }
});
// A reload may restore what was chosen in the controls.
page.showLook();
