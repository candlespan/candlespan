import { createChart } from '@candlespan/core';
import { customButton } from '@candlespan/core/custom-button';
import { language, type ChartModule } from '@candlespan/core/i18n';
import { dark, greenRed, light, theme } from '@candlespan/core/theme';
import { builtIn, indicators } from '@candlespan/indicators';
import { createMarket } from '../made-up-market.ts';

const { datafeed } = createMarket({ seed: 7, start: 100 });

// Made once: a chart keeps the modules that are in the next list too, and only changes the others.
const studies = indicators({ available: builtIn, initial: [{ id: 'sma' }] });
const looks = [
  theme(dark),
  theme(light),
  theme({ ...dark, ...greenRed.dark }),
  // Your own colors.
  theme({ ...light, background: '#fbf7ef', up: '#0f766e', down: '#b45309' }),
];

// A file of its own for each, so the page loads only what somebody picks.
const languages: Record<string, () => Promise<ChartModule>> = {
  English: async () => language({ locale: 'en-GB' }),
  Deutsch: () =>
    Promise.all([import('@candlespan/core/i18n/de'), import('@candlespan/indicators/i18n/de')]).then(
      ([chart, studies]) => language(chart.de, studies.de),
    ),
  Español: () =>
    Promise.all([import('@candlespan/core/i18n/es'), import('@candlespan/indicators/i18n/es')]).then(
      ([chart, studies]) => language(chart.es, studies.es),
    ),
  Français: () =>
    Promise.all([import('@candlespan/core/i18n/fr'), import('@candlespan/indicators/i18n/fr')]).then(
      ([chart, studies]) => language(chart.fr, studies.fr),
    ),
  Italiano: () =>
    Promise.all([import('@candlespan/core/i18n/it'), import('@candlespan/indicators/i18n/it')]).then(
      ([chart, studies]) => language(chart.it, studies.it),
    ),
  Polski: () =>
    Promise.all([import('@candlespan/core/i18n/pl'), import('@candlespan/indicators/i18n/pl')]).then(
      ([chart, studies]) => language(chart.pl, studies.pl),
    ),
  Português: () =>
    Promise.all([import('@candlespan/core/i18n/pt-BR'), import('@candlespan/indicators/i18n/pt-BR')]).then(
      ([chart, studies]) => language(chart.ptBR, studies.ptBR),
    ),
  Türkçe: () =>
    Promise.all([import('@candlespan/core/i18n/tr'), import('@candlespan/indicators/i18n/tr')]).then(
      ([chart, studies]) => language(chart.tr, studies.tr),
    ),
  Русский: () =>
    Promise.all([import('@candlespan/core/i18n/ru'), import('@candlespan/indicators/i18n/ru')]).then(
      ([chart, studies]) => language(chart.ru, studies.ru),
    ),
  中文: () =>
    Promise.all([import('@candlespan/core/i18n/zh-CN'), import('@candlespan/indicators/i18n/zh-CN')]).then(
      ([chart, studies]) => language(chart.zhCN, studies.zhCN),
    ),
  日本語: () =>
    Promise.all([import('@candlespan/core/i18n/ja'), import('@candlespan/indicators/i18n/ja')]).then(
      ([chart, studies]) => language(chart.ja, studies.ja),
    ),
  한국어: () =>
    Promise.all([import('@candlespan/core/i18n/ko'), import('@candlespan/indicators/i18n/ko')]).then(
      ([chart, studies]) => language(chart.ko, studies.ko),
    ),
};

let look = 0;
let words = language({ locale: 'en-GB' });
const nextLook = customButton({ name: 'look', label: 'Another look', onPress: () => show(++look, words) });
const modules = () => [looks[look % looks.length]!, words, studies, nextLook];

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5s',
  datafeed,
  modules: modules(),
});

function show(nextLook: number, nextWords: ChartModule): void {
  look = nextLook;
  words = nextWords;
  chart.update({ modules: modules() });
}

const buttons = Object.entries(languages).map(([name, load]) => {
  const button = document.createElement('button');
  button.textContent = name;
  button.ariaPressed = String(name === 'English');
  button.onclick = async () => {
    for (const each of buttons) {
      each.ariaPressed = String(each === button);
    }
    const loaded = await load();
    // Somebody may have picked another one in the meantime.
    if (button.ariaPressed === 'true') {
      show(look, loaded);
    }
  };
  return button;
});
document.querySelector('header')!.append(...buttons);
