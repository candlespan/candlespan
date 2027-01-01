// Usage: node test/bundle.ts, after `npm run build`. Installs the packages in an app, builds the app with Vite, and fails when a page loads code
// of a module too early, twice, or without using it.
import assert from 'node:assert/strict';
import { cpSync, existsSync, globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, type Rolldown } from 'vite';
import { core, entryOf, nameOf, packages, peersOf } from '../build/packages.ts';
import { bars } from '../src/chart-types/bars.ts';
import { baseline } from '../src/chart-types/baseline.ts';
import { heikinAshi } from '../src/chart-types/heikin-ashi.ts';
import { area, line } from '../src/chart-types/line.ts';
import packaging from '../tsdown.config.ts';

type Chunk = Rolldown.OutputChunk;

const UNUSED_LIMIT = 2_000;
/** Texts of the modules in test/bundle/app.ts, with the file that shows each. Polish also has the English ones, as keys. */
const TEXTS = {
  Nieaktualne: 'src/i18n/pl.ts',
  'Chart type: {type}': 'src/chart-types/menu.ts',
  Logarithmic: 'src/scales/menu.ts',
  'needs the name of a time zone': 'src/menus/look.ts',
  'Not for this symbol': 'src/menus/interval-menu.ts',
  'Several things here': 'src/hit-list.ts',
  'must be a list of tools': 'src/drawings/options.ts',
  'legendRows needs a function': 'src/legend-rows.ts',
  'pricesAt needs an interval and a timezone': 'src/other-symbols/prices.ts',
  'Add a symbol to compare': 'src/compare/field.ts',
  'pointInput needs press': 'src/point-input.ts',
  Indicators: 'src/indicators/menu.ts',
  'No symbols found': 'src/controls/search/match-list.ts',
  'my-average': 'studies.ts',
  'stopped by your broker': 'src/scripts/texts.ts',
  'Press Add to chart to see it': 'src/scripts/editor/panel.ts',
};
/** The entry points besides the core. Each is `src/x.ts` and everything in `src/x/`. */
const EXTRAS = globSync((packaging as { entry: string[] }).entry)
  .map((path) => path.replace(/\.ts$/, ''))
  .filter((name) => name !== 'src/index')
  .sort();
const MODULES = EXTRAS.filter((name) => name !== 'src/tradingview' && !peersOf(entryOf(`${name}.ts`)!.owner).length);

const app = mkdtempSync(join(tmpdir(), 'candlespan-bundle-'));

/** The chunks that the page needs to start, and those that it loads when it asks for them. */
async function bundle(input: string): Promise<{ first: Chunk[]; later: Chunk[] }> {
  const result = await build({
    root: app,
    configFile: false,
    logLevel: 'warn',
    // Vite does not read the source maps of a package by itself. They tell which files of src/ are in a chunk.
    plugins: [
      {
        name: 'source-maps',
        load: (id) =>
          existsSync(`${id}.map`)
            ? { code: readFileSync(id, 'utf8'), map: readFileSync(`${id}.map`, 'utf8') }
            : undefined,
      },
    ],
    build: { write: false, sourcemap: 'hidden', rolldownOptions: { input: join(app, input) } },
  });
  const chunks = (result as Rolldown.RolldownOutput).output.filter((each) => each.type === 'chunk');
  const names = new Set(chunks.filter(({ isEntry }) => isEntry).map(({ fileName }) => fileName));
  // A set also visits what is added on the way.
  for (const name of names) {
    chunks.find(({ fileName }) => fileName === name)!.imports.forEach((each) => names.add(each));
  }
  return {
    first: chunks.filter((each) => names.has(each.fileName)),
    later: chunks.filter((each) => !names.has(each.fileName)),
  };
}

const sourcesOf = (chunks: Chunk[]) =>
  chunks.flatMap(({ map }) => map?.sources ?? []).map((path) => path!.slice(path!.lastIndexOf('/src/') + 1));

const extrasIn = (chunks: Chunk[]) =>
  EXTRAS.filter((name) => sourcesOf(chunks).some((path) => path === `${name}.ts` || path.startsWith(`${name}/`)));

const has = (chunks: Chunk[], text: string) => chunks.some(({ code }) => code.includes(text));

const size = (chunks: Chunk[]) => chunks.reduce((sum, { code }) => sum + code.length, 0);
const kilobytes = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`;

async function checkLazy(): Promise<void> {
  const { first, later } = await bundle('app.ts');
  for (const [text, file] of Object.entries(TEXTS)) {
    assert.ok(!has(first, text), `"${text}" is in the first chunk`);
    const own = later.filter((chunk) => sourcesOf([chunk]).some((path) => path.endsWith(file)));
    assert.ok(has(own, text), `"${text}" is in no later chunk with ${file}, so looking for it proves nothing`);
  }
  const doors = later.filter((chunk) => sourcesOf([chunk]).some((path) => /^src\/scripts(\/editor)?\.ts$/.test(path)));
  const inDoors = sourcesOf(doors).filter((path) => /^src\/scripts\/(editor\/|saving)/.test(path));
  assert.deepEqual([doors.length, inDoors], [2, []], 'what opens the editor contains a part of it');
  assert.deepEqual(extrasIn(first), [], 'the first chunk has code of a module');
  // Polish stands for all languages.
  assert.deepEqual(
    extrasIn(later),
    MODULES.filter((name) => !/^src\/i18n\/(?!pl\b)/.test(name)),
    'test/bundle/app.ts has to load every module lazily',
  );
  const sources = sourcesOf([...first, ...later]);
  assert.deepEqual(
    sources.filter((path, i) => sources.indexOf(path) !== i),
    [],
    'files that are in two chunks',
  );
  console.log(
    `ok lazy modules: ${kilobytes(size(first))} first, ${kilobytes(size(later))} in ${later.length} chunks later`,
  );
}

async function checkCore(): Promise<void> {
  writeFileSync(join(app, 'core.js'), "import { createChart } from '@candlespan/core'\ncreateChart(document.body, {})");
  const alone = Object.values(await bundle('core.js')).flat();
  assert.ok(sourcesOf(alone).includes('src/index.ts'), 'the app with createChart does not contain it');
  assert.deepEqual(extrasIn(alone), [], 'an app that only imports createChart contains something else');
  assert.deepEqual(
    sourcesOf(alone).filter((path) => path.startsWith('src/wrappers/')),
    [],
    'it contains what is for a framework',
  );
  console.log(`ok only createChart: ${kilobytes(size(alone))}`);
}

async function checkUnused(): Promise<void> {
  // The modules too: without "sideEffects" in package.json the core alone stays below the limit, the indicators do not.
  const names = [core.name, ...MODULES.map((name) => nameOf(`${name}.ts`))];
  // Not in TypeScript, which removes an import that is not used.
  writeFileSync(join(app, 'unused.js'), names.map((name, i) => `import * as unused${i} from '${name}'`).join('\n'));
  const unused = size(Object.values(await bundle('unused.js')).flat());
  assert.ok(unused <= UNUSED_LIMIT, `an app that imports everything and uses nothing has ${kilobytes(unused)}`);
  console.log(`ok all imported, nothing used: ${kilobytes(unused)}`);
}

async function checkOneMenu(): Promise<void> {
  const sizes: string[] = [];
  for (const [name, path, other] of [
    ['chartSettings', 'chart-settings', 'Not for this symbol'],
    ['intervalMenu', 'interval-menu', 'needs the name of a time zone'],
  ] as const) {
    writeFileSync(
      join(app, `${name}.js`),
      `import { ${name} } from '@candlespan/toolbar/${path}'\nconsole.log(${name}())`,
    );
    const one = Object.values(await bundle(`${name}.js`)).flat();
    assert.ok(!has(one, other), `an app that only imports ${name} contains "${other}"`);
    sizes.push(`${name} ${kilobytes(size(one))}`);
  }
  console.log(`ok one menu: ${sizes.join(', ')}`);
}

async function checkOneType(): Promise<void> {
  const code =
    "import { chartType, line } from '@candlespan/chart-types'\nconsole.log(chartType({ available: [line] }))";
  writeFileSync(join(app, 'one-type.js'), code);
  const one = Object.values(await bundle('one-type.js')).flat();
  assert.ok(has(one, line.icon!), 'the app with one chart type does not contain it');
  for (const { id, icon } of [area, bars, baseline, heikinAshi]) {
    assert.ok(!has(one, icon!), `an app with one chart type contains "${id}" too: is its definition marked PURE?`);
  }
  console.log(`ok one chart type: ${kilobytes(size(one))}`);
}

async function checkOneDrawing(): Promise<void> {
  // Built, because Node cannot read all of TypeScript.
  const all = Object.entries(
    (await import(
      join(app, 'node_modules/@candlespan/drawings/dist/drawings.js')
    )) as typeof import('../src/drawings.ts'),
  ).flatMap(([name, each]) => ('shapes' in each ? [{ name, icon: each.icon! }] : []));
  assert.ok(all.length > 1, 'the package has no tools, so looking for them proves nothing');
  const code =
    "import { drawings, trendLine } from '@candlespan/drawings'\nconsole.log(drawings({ available: [trendLine] }))";
  writeFileSync(join(app, 'one-drawing.js'), code);
  const one = Object.values(await bundle('one-drawing.js')).flat();
  for (const { name, icon } of all) {
    assert.equal(
      has(one, icon),
      name === 'trendLine',
      `an app with only "trendLine" and "${name}": is each definition marked PURE?`,
    );
  }
  console.log(`ok one drawing tool of ${all.length}: ${kilobytes(size(one))}`);
}

async function checkOneIndicator(): Promise<void> {
  // Built, because Node cannot read all of TypeScript.
  const indicators = (await import(
    join(app, 'node_modules/@candlespan/indicators/dist/indicators.js')
  )) as typeof import('../src/indicators.ts');
  const all = Object.entries(indicators).flatMap(([name, each]) =>
    'id' in each ? [{ name, words: each.description! }] : [],
  );
  const withOnly = async (names: readonly string[]) => {
    const list = names.join(', ');
    writeFileSync(
      join(app, 'indicators.js'),
      `import { indicators, ${list} } from '@candlespan/indicators'\nconsole.log(indicators({ available: [${list}] }))`,
    );
    return Object.values(await bundle('indicators.js')).flat();
  };
  const sizes: string[] = [];
  // One that is a call of its own, and one from a function that several share.
  for (const only of ['sma', 'momentum']) {
    const one = await withOnly([only]);
    for (const { name, words } of all) {
      assert.equal(
        has(one, words),
        name === only,
        `an app with only "${only}" and "${name}": is each definition marked PURE?`,
      );
    }
    sizes.push(`${only} ${kilobytes(size(one))}`);
  }
  const every = await withOnly(all.map(({ name }) => name));
  console.log(`ok one indicator: ${sizes.join(', ')}, all ${all.length} ${kilobytes(size(every))}`);
}

try {
  for (const { name, folder } of packages) {
    for (const part of ['dist', 'package.json']) {
      cpSync(join(folder, part), join(app, 'node_modules', name, part), { recursive: true });
    }
  }
  cpSync('test/bundle', app, { recursive: true });
  await checkLazy();
  await checkCore();
  await checkOneType();
  await checkOneDrawing();
  await checkOneIndicator();
  await checkOneMenu();
  await checkUnused();
} finally {
  rmSync(app, { recursive: true });
}
