import { expect, test } from 'vitest';
import { forbiddenImports, isExampleModule, wrapperOf } from '../helpers/import-rules.ts';
import { files, importsOf, offenders, type SourceFile } from '../helpers/sources.ts';

/** A tool says what stands where, and knows nothing else: neither a chart nor a page. */
const forbiddenInTools = (sources: SourceFile[]) =>
  sources
    .filter(({ path }) => path.startsWith('src/drawings/tools/'))
    .flatMap((file) =>
      importsOf(file)
        .filter(({ target }) => file.path.endsWith('/define.ts') || target !== 'src/drawings/tools/define.ts')
        .map(({ target }) => `${file.path} -> ${target}`),
    );

const compositionRoots = ['src/index.ts', 'src/tradingview.ts', 'examples/main.ts'];

test('finds the sources', () => {
  expect(files.map((file) => file.path)).toContain('src/types.ts');
});

test('only composition roots create the renderer and the frame scheduler', () => {
  // A declaration is not a call.
  const call = /(?<!function )\b(createWebGlRenderer|createFrameScheduler)\(/;
  expect(
    offenders(({ path, text }) => !path.startsWith('test/') && !compositionRoots.includes(path) && call.test(text)),
  ).toEqual([]);
});

test('input handlers do not import the chart view', () => {
  expect(
    offenders(
      ({ path, text }) => /^src\/chart\/.*-input\.ts$/.test(path) && /['"][^'"\n]*\/chart-view(\.ts)?['"]/.test(text),
    ),
  ).toEqual([]);
});

test('the core imports no module, and a module imports only public types, pure helpers, controls and its own files', () => {
  expect(forbiddenImports(files.filter(({ path }) => path.startsWith('src/')))).toEqual([]);
});

test('an example of a module imports only types from the core, as a package of somebody else does', () => {
  const examples = files.filter(({ path }) => isExampleModule(path));
  expect(examples).not.toEqual([]);
  expect(forbiddenImports(examples)).toEqual([]);
});

test('an example of the gallery can be copied: short, and with imports from the packages and from next to it only', () => {
  const examples = files.filter(({ path }) => /^examples\/gallery\/.+\//.test(path));
  expect(examples).not.toEqual([]);
  const isOther = (path: string) =>
    !/^(@candlespan\/.+|\.\/[^/]+|\.\.\/(made-up-(market|exchange|days)|deposit)\.ts)$/.test(path);
  const wrong = ({ path, text }: SourceFile) => [
    ...[...text.matchAll(/from '([^']+)'/g)].flatMap(([, from]) => (isOther(from!) ? `${path} -> ${from}` : [])),
    ...(text.split('\n').length > 150 ? [`${path} is too long to read`] : []),
  ];
  expect(examples.flatMap(wrong)).toEqual([]);
});

test('the rule for imports notices what is forbidden', () => {
  const file = (path: string, ...lines: string[]) => ({ path, text: lines.join('\n') });
  const good = [
    file('src/chart/chart-view.ts', "import { a } from '../host/module-host.ts'", "import type { B } from './b.ts'"),
    file(
      'src/volume.ts',
      "import { formatNumber } from './scale/price-labels.ts'",
      "import type { ChartModule } from './module-types.ts'",
      "import { dark } from './default-theme.ts'",
      "export { helper } from './volume/helper.ts'",
    ),
    file('src/chart/legend.ts', "import { a } from '../controls/element.ts'"),
    file('src/indicators/menu.ts', "import { a } from '../controls/popup.ts'"),
    file('src/indicators/options.ts', "import { isObject } from '../tell-page.ts'"),
    file(
      'src/controls/values.ts',
      "import { a } from './icons.ts'",
      "import { b } from '../render/rgba.ts'",
      "import type { Theme } from '../types.ts'",
    ),
    file('src/volume/helper.ts', "import { a } from '../interval.ts'", "import type { Bar } from '../types.ts'"),
    file('src/react.ts', "export { a } from './react/candlespan-chart.ts'"),
    file(
      'src/react/candlespan-chart.ts',
      "import { a } from 'react'",
      "import { b } from '../index.ts'",
      "import { c } from '../wrappers/changes.ts'",
    ),
    file('src/wrappers/changes.ts', "import type { a } from '../index.ts'"),
    file(
      'examples/modules/menu.ts',
      "import type { Bar } from '@candlespan/core'",
      "import { helper } from './helper.ts'",
    ),
    file(
      'src/tradingview/a.ts',
      "import type { SymbolSearch } from '../symbol-search.ts'",
      "import { checkBars } from '../data/bars.ts'",
    ),
  ];
  expect(forbiddenImports(good)).toEqual([]);
  const bad = [
    file('src/index.ts', "export * from './volume.ts'", "const lazy = () => import('./indicators.ts')"),
    file('src/chart/chart-view.ts', "import type { Definition } from '../indicators/define.ts'"),
    file(
      'src/indicators/menu.ts',
      'import {',
      '  a,',
      '  b,',
      "} from '../chart/listen.ts'",
      "import type { Loader } from '../data/loader.ts'",
      "import { ChartError } from '../types.ts'",
      "import { volume } from '../volume.ts'",
      "import 'react'",
    ),
    file(
      'src/controls/popup.ts',
      "import { listen } from '../chart/listen.ts'",
      "import type { Menu } from '../indicators/menu.ts'",
      "import type { Palette } from '../render/theme.ts'",
      "import { ChartError } from '../types.ts'",
    ),
    file(
      'src/react/candlespan-chart.ts',
      "import type { Bar } from '../types.ts'",
      "import { volume } from '../volume.ts'",
    ),
    file('src/wrappers/changes.ts', "import { a } from 'react'", "import { b } from '../react/change-watch.ts'"),
    file('src/chart/legend.ts', "import { a } from '../wrappers/changes.ts'"),
    file('src/volume.ts', "import { a } from './wrappers/changes.ts'"),
    file(
      'examples/modules/menu.ts',
      "import { createChart } from '@candlespan/core'",
      "import type { Indicator } from '@candlespan/indicators'",
      "import type { Bar } from '../../src/types.ts'",
    ),
    file(
      'src/tradingview/search.ts',
      "import { symbolSearch } from '../symbol-search.ts'",
      "import { Loader } from '../data/loader.ts'",
      "import { ChartView } from '../chart/chart-view.ts'",
      "import { button } from '../controls/button.ts'",
    ),
  ];
  expect(forbiddenImports(bad)).toEqual([
    'src/index.ts -> src/volume.ts',
    'src/index.ts -> src/indicators.ts',
    'src/chart/chart-view.ts -> src/indicators/define.ts',
    'src/indicators/menu.ts -> src/chart/listen.ts',
    'src/indicators/menu.ts -> src/data/loader.ts',
    'src/indicators/menu.ts -> src/types.ts',
    'src/indicators/menu.ts -> src/volume.ts',
    'src/indicators/menu.ts -> react',
    'src/controls/popup.ts -> src/chart/listen.ts',
    'src/controls/popup.ts -> src/indicators/menu.ts',
    'src/controls/popup.ts -> src/render/theme.ts',
    'src/controls/popup.ts -> src/types.ts',
    'src/react/candlespan-chart.ts -> src/types.ts',
    'src/react/candlespan-chart.ts -> src/volume.ts',
    'src/wrappers/changes.ts -> react',
    'src/wrappers/changes.ts -> src/react/change-watch.ts',
    'src/chart/legend.ts -> src/wrappers/changes.ts',
    'src/volume.ts -> src/wrappers/changes.ts',
    'examples/modules/menu.ts -> @candlespan/core',
    'examples/modules/menu.ts -> @candlespan/indicators',
    'examples/modules/menu.ts -> src/types.ts',
    'src/tradingview/search.ts -> src/symbol-search.ts',
    'src/tradingview/search.ts -> src/data/loader.ts',
    'src/tradingview/search.ts -> src/chart/chart-view.ts',
    'src/tradingview/search.ts -> src/controls/button.ts',
  ]);
});

test('a drawing tool imports only what defines one', () => {
  expect(files.map(({ path }) => path)).toContain('src/drawings/tools/define.ts');
  expect(forbiddenInTools(files)).toEqual([]);
  const file = (path: string, text: string) => ({ path, text });
  expect(
    forbiddenInTools([
      file('src/drawings/tools/ray.ts', "import { defineDrawing } from './define.ts'"),
      file('src/drawings/chart/strokes.ts', "import type { Painter } from '../../module-types.ts'"),
      file('src/drawings/tools/arrow.ts', "import { trendLine } from './trend-line.ts'"),
      file('src/drawings/tools/box.ts', "import type { Painter } from '../../module-types.ts'"),
      file('src/drawings/tools/define.ts', "import { isObject } from '../../tell-page.ts'"),
    ]),
  ).toEqual([
    'src/drawings/tools/arrow.ts -> src/drawings/tools/trend-line.ts',
    'src/drawings/tools/box.ts -> src/module-types.ts',
    'src/drawings/tools/define.ts -> src/tell-page.ts',
  ]);
});

/** Arithmetic with an end of a range: that is how a value becomes a height, and a height a value. */
const arithmetic =
  /[\w)\]]\s*(?:\*\*|[-+*/])\s*\(*(?:\w+[!?]?\.)*\w*range[!?]?\.(?:min|max)\b|\brange[!?]?\.(?:min|max)\)*\s*(?:\*\*|[-+*]|\/(?![/*]))/i;

test('only the price axis turns a value into a height', () => {
  // The axis itself, and the two that choose ticks.
  const owners = ['src/scale/price-axis.ts', 'src/scale/price-labels.ts', 'src/scales/logarithm.ts'];
  expect(
    offenders(({ path, text }) => path.startsWith('src/') && !owners.includes(path) && arithmetic.test(text)),
  ).toEqual([]);
});

test('the rule for the price axis notices what is forbidden', () => {
  for (const good of [
    'Math.max(-range.min, range.max)',
    'value < axis.range.min',
    '[range.min, range.max]',
    '`from ${range.min} to ${range.max}`',
    'range.max // the top',
  ]) {
    expect(good).not.toMatch(arithmetic);
  }
  for (const bad of [
    '(range.max - price) / span',
    'price - axis.range.min',
    'range!.max * 2',
    'height * (range.max - value)',
    'layout.range?.max - 1',
  ]) {
    expect(bad).toMatch(arithmetic);
  }
});

test('only the package for a framework needs that framework', () => {
  const needing = (sources: SourceFile[]) =>
    sources
      .filter(({ path }) => path.startsWith('src/'))
      .filter((file) =>
        importsOf(file).some(
          ({ target }) => wrapperOf(target) !== undefined && wrapperOf(target) !== wrapperOf(file.path),
        ),
      )
      .map(({ path }) => path);
  expect(needing(files)).toEqual([]);
  const bad = ["import { a } from 'react/jsx-runtime'", "export type { Props } from './react.ts'"];
  expect(needing(bad.map((text) => ({ path: 'src/index.ts', text })))).toHaveLength(2);
});

test('no file of the library is imported only for its effect', () => {
  // "sideEffects": false in package.json removes such an import, from dist/ too, and nothing says so.
  const bare = /^import\s*['"]/m;
  expect("import './register.ts'").toMatch(bare);
  expect(offenders(({ path, text }) => path.startsWith('src/') && bare.test(text))).toEqual([]);
});
