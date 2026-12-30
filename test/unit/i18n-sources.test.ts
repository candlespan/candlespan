// Which texts the sources show to a trader, and whether each has a translation.
import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { texts as alertTexts } from '../../src/alerts/texts.ts';
import { PRICES } from '../../src/controls/inputs.ts';
import { texts as priceTexts } from '../../src/controls/price-text.ts';
import { texts as dataTexts } from '../../src/data/texts.ts';
import type { Fact, MarketInfo } from '../../src/market-info.ts';
import * as drawingTools from '../../src/drawings.ts';
import { drawings, type AnyTool, type DrawingInputs } from '../../src/drawings.ts';
import { pl } from '../../src/i18n/pl.ts';
import { builtIn, correlation, type Indicator } from '../../src/indicators.ts';
import { STUDIES } from '../../src/indicators/volume-studies/definitions.ts';
import { steps as studySteps, texts as studyTexts } from '../../src/indicators/volume-studies/texts.ts';
import { pl as ofIndicators } from '../../src/i18n/pl/indicators.ts';
import { pl as ofScripts } from '../../src/i18n/pl/scripts.ts';
import { compare } from '../../src/compare.ts';
import { linked } from '../../src/linked.ts';
import { chartSettings } from '../../src/menus/chart-settings.ts';
import type { AnyModule } from '../../src/module-types.ts';
import { RUN_TEXTS } from '../../src/run/problem.ts';
import { texts as scriptTexts } from '../../src/scripts/texts.ts';
import { texts as storageTexts } from '../../src/storage/texts.ts';
import { texts as setTexts } from '../../src/indicators/sets/texts.ts';
import { volume } from '../../src/volume.ts';
import { packageOf } from '../helpers/sources.ts';

const src = fileURLToPath(new URL('../../src/', import.meta.url));

/** Where a source has a text for traders. Some reach the chart as the message of an error. */
const callsOf = (path: string): RegExp[] => [
  /\b(?:text|translate)\(/g,
  /\bChartError\(\s*'webgl-unavailable',/g,
  // Why a frame cannot be drawn.
  ...(path.endsWith('webgl-renderer.ts') ? [/\bnew Error\(/g] : []),
  ...(path.endsWith('reason-of.ts') ? [/\breturn (?=['"`])/g] : []),
];

const BEFORE_TEXT =
  /(?:text\(|translate\((?:[^,()'"`]|\(\))+,|new Error\(|ChartError\(\s*'[\w-]+',|finding\((?:[^,()]+,){2}|return)\s*/;
const PLAIN_TEXT = /(?:'([^'\\]+)'|"([^"\\]+)"|`([^`\\$]+)`)\s*[,)};]/;
const READABLE = new RegExp(`^${BEFORE_TEXT.source}${PLAIN_TEXT.source}`);
/** To its end, or to a call in it that has arguments. */
const CALL = /^.+?\((?:[^()]|\(\))*\)?/s;

/** The texts in a source, and the calls that pass anything but a plain text. */
function textsOf(path: string, source: string): { texts: string[]; unread: string[] } {
  const calls = callsOf(path).flatMap((call) => [...source.matchAll(call)].map(({ index }) => source.slice(index)));
  const texts = calls.map((call) => READABLE.exec(call)?.slice(1).find(Boolean));
  const unread = calls
    .filter((_, i) => !texts[i])
    .map((call) => `${path}: ${CALL.exec(call)![0].replace(/\s+/g, ' ').replace('( ', '(')}`);
  return { texts: texts.filter((text) => text !== undefined), unread };
}

/** The names of our indicators and the labels of their inputs. The chart translates them when it shows them. */
const namesAndLabels = [...(builtIn as readonly Indicator[]), correlation(['SPX']) as Indicator, ...STUDIES].flatMap(
  ({ name, description, keywords = [], group, inputs }) => [
    name,
    description!,
    ...keywords,
    group!,
    ...Object.values(inputs).map(({ label }) => label),
    ...Object.values(inputs).flatMap((input) => (input.type === 'choice' ? Object.values(input.labels ?? {}) : [])),
  ],
);

/** What the editor suggests to a broker who writes facts about a market. */
const marketTexts: (Fact['label'] | MarketInfo['kind'])[] = [
  'Base currency',
  'Price currency',
  'Price step',
  'Contract size',
  'Smallest order',
  'Largest order',
  'Order step',
  'Smallest stop distance',
  'Margin',
  'Commission',
  'Overnight, long',
  'Overnight, short',
  'Expires',
  'Country',
  'Sector',
  'ISIN',
  'Share',
  'Fund',
  'Index',
  'Currency pair',
  'Crypto',
  'Commodity',
  'Future',
  'Option',
  'CFD',
];

/** What a script did wrong, alone and with the line. */
const runTexts = Object.values(RUN_TEXTS).flatMap((text) => [text, `line {line}: ${text}`]);

/** Their text comes from a call that is read, from `ChartError`, from the datafeed or from an indicator. */
const DYNAMIC = [
  // The name of a type, from its module.
  'chart/pane-rows.ts: translate(about.language, type.name)',
  'chart/chart-state.ts: translate(language, state.message)',
  // For the list that a module has brought.
  'chart/chart-view.ts: translate(this.language, english)',
  'chart/hit-list-place.ts: text(english: string)',
  'chart/module-input.ts: text(english: string)',
  'chart/legend.ts: translate(language, state.message)',
  'chart/legend.ts: translate(language, drawFailure)',
  // The title of a module.
  'chart/module-messages.ts: translate(language, module)',
  'chart-types/attach.ts: text(chosen.name)',
  'chart-types/level.ts: text(type.name)',
  'chart-types/levels.ts: text(type.name)',
  // Why a typed price is none.
  'chart-types/levels.ts: text(read.reason.text, read.reason.values)',
  // The row of a type, which has no `chart` to translate it.
  'chart-types/guard.ts: text(label)',
  'chart-types/guard.ts: text(note.text)',
  'chart-types/menu.ts: text(name)',
  'chart-types/menu.ts: text(shown.name)',
  // What the page has written on its buttons, panels and dialogs.
  // The reasons of `reasonAgainst`, with other limits.
  'controls/inputs.ts: text(english, Object.fromEntries',
  'controls/page-button.ts: text(settings.label)',
  'context-menu/custom-item.ts: text(label)',
  'custom-dialog.ts: text(settings.title)',
  'custom-panel.ts: text(settings.title)',
  // The name that a module gives to its field and list.
  'controls/search/field.ts: text(this.look.name)',
  'controls/search/match-list.ts: text(this.name)',
  // From the integrator, or the default.
  'controls/search/field.ts: text(this.settings.placeholder)',
  // The name of a tool, its group and its points, and its settings.
  'drawings/chart/by-hand.ts: text(name)',
  'drawings/chart/speech.ts: text(name)',
  'drawings/controls.ts: text(group)',
  'drawings/controls.ts: text(group)',
  'drawings/form.ts: text(own)',
  'drawings/bar.ts: text(input.label)',
  'drawings/bar.ts: text(input.label)',
  'drawings/bar.ts: text(tool.name)',
  'drawings/bar.ts: text(input.labels?.[each] ?? String',
  'drawings/chart/chart-drawings.ts: text(tool.name)',
  'drawings/chart/speech.ts: text(tool.name)',
  'drawings/chart/speech.ts: text(tool.name)',
  'drawings/chart/speech.ts: text(tool.name)',
  'drawings/chart/words.ts: text(tool.name)',
  'drawings/chart/words.ts: text(tool.name)',
  'drawings/tools/define.ts: text(english: string, values?: Record<string, string | number>)',
  'drawings/form.ts: text(input.label)',
  // An interval, which a page can write in its own way.
  'drawings/form.ts: text(each)',
  'drawings/list.ts: text(upTo)',
  // Of the page: the text of a mark.
  "indicators/draw-marks.ts: text(x, y, text, { color, align: 'center' })",
  // Why a typed price is none.
  'drawings/form.ts: text(read.reason.text, read.reason.values)',
  'drawings/form.ts: text(tool.name)',
  'drawings/controls.ts: text(name)',
  'drawings/controls.ts: text(name)',
  'drawings/controls.ts: text(name)',
  'drawings/controls.ts: text(on.name)',
  // A text in the plot, which its module has translated.
  'drawings/chart/layer.ts: text(x, y, text, { color: this.clear',
  'module-types.ts: text(x: number, y: number, text: string, look: TextLook)',
  'render/pane-painter.ts: text(x, y, text, look)',
  'definition.ts: text(reason)',
  // A letter or a number in the plot.
  'events/paint.ts: text(at, y, words, { color: colors.text, size: 11, ...more })',
  // Why a write was refused: one of our texts, or the sentence of the server.
  'alerts/attach.ts: text(message)',
  'alerts/form-view.ts: text(error.message)',
  'alerts/form-view.ts: text(found.reason.text, found.reason.values)',
  'alerts/paint.ts: text(x - halfWidth + PADDING + BELL + GAP, y, words.text, { color: text, size: SIZE })',
  'host/module-chart.ts: translate(list.language(), english, values)',
  'indicators/indicator-layer.ts: text(indicator.name)',
  'indicators/indicator-layer.ts: text(indicator.name)',
  'indicators/indicator-layer.ts: text(indicator.name)',
  // Of the server of the page.
  'layouts/menu.ts: text(problem.text, problem.values)',
  // What a study says, or its credit.
  'indicators/later-row.ts: text(shown.text, shown.values)',
  'indicators/menu.ts: text(description)',
  'indicators/menu.ts: text(lock.reason)',
  'indicators/menu.ts: text(word)',
  'indicators/menu.ts: text(name)',
  // The name of one from a list that does not work.
  'indicators/menu.ts: text(name)',
  // The heading of a list that arrives later.
  'indicators/menu.ts: text(title.text, title.values)',
  'indicators/settings-form.ts: text(indicator.name)',
  'indicators/settings-form.ts: text(indicator.name)',
  'controls/settings-field.ts: text(input.label)',
  // An option of a choice.
  'controls/settings-field.ts: text(label)',
  'controls/settings-field.ts: text(name)',
  'controls/settings-field.ts: text(name)',
  'indicators/settings-form.ts: text(reason, Object.fromEntries',
  'indicators/undo-row.ts: text(item.name)',
  'indicators/volume-studies/attach.ts: text(item.indicator.name)',
  'indicators/volume-studies/hands.ts: text(indicator.name)',
  'indicators/volume-studies/hands.ts: text(item.indicator.name)',
  'indicators/volume-studies/row.ts: text(indicator.name)',
  // The set of a page, what it has in it, and what a storage has said.
  'indicators/sets/attach.ts: text(cause.shown.text, cause.shown.values)',
  'indicators/sets/attach.ts: text(problem.text, problem.values)',
  'indicators/sets/attach.ts: text(texts.gone)',
  'indicators/sets/plan.ts: text(indicator.inputs[name]!.label)',
  'indicators/sets/plan.ts: text(input.labels?.[word] ?? word)',
  'indicators/sets/plan.ts: text(PRICES[word as keyof typeof PRICES] ?? word)',
  'indicators/sets/plan.ts: text(item.name)',
  'indicators/sets/attach.ts: text(name)',
  'indicators/waiting-layer.ts: text(name)',
  // The name that a trader has written in a script, and what a run, a compiler or a storage has said.
  'scripts/editor/open-editor.ts: text(problem, values)',
  'scripts/editor/earlier-view.ts: text(problem.text, problem.values)',
  'scripts/editor/import-view.ts: text(problem.text, problem.values)',
  'scripts/editor/import-view.ts: text(problem.text, problem.values)',
  'scripts/editor/menus.ts: text(name)',
  'scripts/editor/menus.ts: text(name)',
  'scripts/editor/menus.ts: text(name)',
  'scripts/editor/menus.ts: text(state.problem.text, state.problem.values)',
  'scripts/editor/open-editor.ts: text(session.name)',
  'scripts/editor/panel.ts: text(each.text, each.values)',
  'scripts/editor/panel.ts: text(why.problem.text, why.problem.values)',
  'scripts/editor/panel.ts: text(outcome.problem.text, outcome.problem.values)',
  'scripts/editor/where-kept.ts: text(problem.text, problem.values)',
  // Names from the script of the trader, and the table of prices.
  'scripts/editor/stays.ts: text(input.label)',
  'scripts/editor/stays.ts: text(input.labels?.[word] ?? word)',
  'scripts/editor/stays.ts: text(PRICES[word as keyof typeof PRICES] ?? word)',
  // Of a file.
  'scripts/editor/page-files.ts: text()',
  // In English for the support of the broker.
  'scripts/study.ts: translate(undefined, text, values)',
  // Why a storage gives no scripts, in English for the developer.
  'scripts/library.ts: translate(undefined, problem!.text, problem!.values)',
  // In English for a developer.
  'settings-check.ts: translate(undefined, text, values)',
  // What the loader says, which `chart/chart-state.ts` translates for the main symbol.
  'other-symbols/loaded-symbol.ts: translate(this.chart.language(), state.message)',
  // The functions themselves.
  'controls/content.ts: text(english: string, values?: Record<string, string | number>)',
  // An interval such as 1m, for a broker who writes it in another way.
  'chart/accessible-name.ts: translate(language, interval)',
  'chart/legend.ts: translate(language, interval)',
  'scale/relative-rules.ts: translate(language, interval)',
  // From the class of a broker, and the labels in `marketTexts`.
  'market-info/hour-rows.ts: text(name)',
  'market-info/panel.ts: text(about)',
  'market-info/panel.ts: text(detail)',
  'market-info/panel.ts: text(info.kind)',
  'market-info/panel.ts: text(label)',
  'market-info/panel.ts: text(market.reason)',
  'market-info/panel.ts: text(title)',
  'market-info/panel.ts: text(warning)',
  'market-info/words.ts: text(state.reason)',
  'market-info/words.ts: text(unit)',
  'market-info/words.ts: text(value)',
  // Of any module: its title and the labels of its settings.
  'menus/settings-form.ts: text(field.label)',
  'menus/settings-form.ts: text(part.title)',
  'menus/interval-menu.ts: text(interval)',
  'menus/interval-menu.ts: text(key)',
  'menus/interval-menu.ts: text(key)',
  'menus/interval-menu.ts: text(reason)',
  'module-types.ts: text(english: string)',
  'navigation.ts: text(at + 6, height - 14, mark.text, { color: theme.text, background: theme.background })',
  'time-travel.ts: text(interval)',
  "other-symbols/other-layers.ts: text(frame.width - NAME_GAP, y, name, { color, align: 'right', background })",
  'module-types.ts: text(english: string, values?: Record<string, string | number>)',
  'text.ts: translate(language: Language | undefined, english: string, values: Record<string, string | number> = {}, )',
];

/** What the form shows of the settings of a module. */
const textsOfTable = ({ settings }: AnyModule) =>
  Object.values(settings!).flatMap((each) =>
    'type' in each ? [each.label, ...(each.type === 'choice' ? Object.values(each.labels ?? {}) : [])] : [],
  );

/** The name of a tool, its group and its points, and what its settings and their options are called. */
const textsOfTool = ({ name, group, pointNames = [], inputs }: AnyTool) => [
  name,
  group!,
  ...pointNames,
  ...Object.values(inputs as DrawingInputs).flatMap((input) => [
    input.label,
    ...(input.type === 'choice' ? Object.values(input.labels ?? {}) : []),
  ]),
];

test('text(), translate(), names and labels: every text has a Polish translation', () => {
  const found = globSync('**/*.ts', { cwd: src }).map((path) => ({
    owner: packageOf(`src/${path}`),
    ...textsOf(path, readFileSync(src + path, 'utf8')),
  }));
  // A call that is not in the list has to pass a plain text: `on ? text('Hide') : text('Show')`.
  expect(found.flatMap(({ unread }) => unread).sort()).toEqual([...DYNAMIC].sort());
  const constants = [alertTexts, dataTexts, PRICES, priceTexts, storageTexts].flatMap((each) => Object.values(each));
  // Its title is shown while it loads and when it has failed, and nowhere else.
  const available = Object.values(drawingTools).flatMap((each) => ('shapes' in each ? [each as AnyTool] : []));
  const titles = [
    chartSettings().title!,
    linked().title!,
    compare().title!,
    drawings({ available }).title!,
    ...available.flatMap(textsOfTool),
  ];
  const ofChart = ['Chart', 'Colors only in this chart', 'Time zone', 'Exchange', 'This computer'];
  const settings = [...ofChart, ...[chartSettings(), linked()].flatMap(textsOfTable)];
  const textsIn = (has: (owner: string) => boolean) =>
    found.filter(({ owner }) => has(owner)).flatMap(({ texts }) => texts);
  // The packages with a table of their own. The texts of the others are less than 1 kB each, so they stand in the core.
  const own = {
    indicators: {
      table: ofIndicators,
      texts: [
        ...namesAndLabels,
        volume().name,
        ...textsOfTable(volume()),
        ...Object.values(setTexts),
        ...Object.values(studyTexts),
        ...Object.values(studySteps),
      ],
    },
    scripts: { table: ofScripts, texts: [...Object.values(scriptTexts), ...runTexts] },
  };
  const sets = Object.entries(own).map(([name, { table, texts }]) => ({
    table,
    texts: new Set([...texts, ...textsIn((owner) => owner === name)]),
  }));
  const texts = new Set([
    ...titles,
    ...settings,
    ...textsIn((owner) => !(owner in own)),
    ...constants,
    ...marketTexts.map(String),
  ]);
  // What two packages say has one translation, in the core. These could come from any of them, so they stand there too.
  for (const text of ['on', 'off', 'Not loaded. Try again', 'needs more history than this page allows'])
    texts.add(text);
  for (const { texts: some } of sets)
    for (const text of some) if (sets.some((other) => other.texts !== some && other.texts.has(text))) texts.add(text);
  expect([...texts]).toEqual(expect.arrayContaining(['Loading', 'Logarithmic']));
  // Each in the table of its package, and none is left over from a text that is gone.
  expect(Object.keys(pl.texts!).sort()).toEqual([...texts].sort());
  for (const each of sets)
    expect(Object.keys(each.table.texts!).sort()).toEqual([...each.texts].filter((text) => !texts.has(text)).sort());
});

test('the search for texts finds them in every form, and says which it cannot read', () => {
  const source = `
    const { text } = chart
    label = chart.text('One')
    label = text("Two's {count}", { count })
    label = translate(this.language, 'Three')
    context.fillText('no', x, y)
    throw new ChartError('webgl-unavailable', 'Four')
    throw new ChartError('datafeed', 'no')
    throw new Error('Five')
    if (!label) { return 'Six' }
    label = translate(
      chart.language,
      'Seven',
    )
    label = translate(list.language(), \`Eight\`)
    label = chart.text(on ? 'Hide' : 'Show')
    label = text(name)
    label = text('No ' + name)
    label = text('No '
      + name)
    label = text(\`No \${name}\`)
    label = text('Nobody\\'s')
    label = translate(pick(a, 'no'), 'no')
    throw new ChartError('webgl-unavailable', reason)`;
  expect(textsOf('volume.ts', source)).toEqual({
    texts: ['One', "Two's {count}", 'Three', 'Seven', 'Eight', 'Four'],
    unread: [
      "volume.ts: text(on ? 'Hide' : 'Show')",
      'volume.ts: text(name)',
      "volume.ts: text('No ' + name)",
      "volume.ts: text('No ' + name)",
      'volume.ts: text(`No ${name}`)',
      "volume.ts: text('Nobody\\'s')",
      'volume.ts: translate(pick',
      "volume.ts: ChartError('webgl-unavailable', reason)",
    ],
  });
  expect(textsOf('render/webgl-renderer.ts', source).texts).toContain('Five');
  expect(textsOf('reason-of.ts', source).texts).toContain('Six');
});
