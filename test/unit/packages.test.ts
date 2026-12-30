// The packages, and how build/packages.ts gives them the files of one build.
import { globSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { core, cut, entries, INTERNAL, isPeer, packages } from '../../build/packages.ts';
import packaging from '../../tsdown.config.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));

/** What a package needs besides the core: the versions that its tests run with. */
const FRAMEWORKS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  '@candlespan/angular': { '@angular/core': '^20.0.0 || ^21.0.0 || ^22.0.0' },
  '@candlespan/react': { react: '^18.0.0 || ^19.0.0', 'react-dom': '^18.0.0 || ^19.0.0' },
  '@candlespan/vue': { vue: '^3.5.0' },
  '@candlespan/svelte': { svelte: '^5.32.0' },
};

test('all packages have one version, and need exactly that one of the core', () => {
  const parts = [
    'scripts',
    ...[
      'alerts',
      'angular',
      'chart-types',
      'compare',
      'context-menu',
      'drawings',
      'events',
      'indicators',
      'layouts',
      'market-info',
      'react',
      'svelte',
      'toolbar',
      'tradingview',
      'vue',
    ],
  ];
  expect(packages.map(({ name }) => name)).toEqual(['core', ...parts.sort()].map((name) => `@candlespan/${name}`));
  for (const { name, version, peerDependencies } of packages.slice(1)) {
    expect({ name, version, peerDependencies }).toEqual({
      name,
      version: core.version,
      peerDependencies: { '@candlespan/core': core.version, ...FRAMEWORKS[name] },
    });
  }
});

test('the build and the checks leave out a framework with all its parts, and nothing else', () => {
  for (const name of ['@angular/core', 'react', 'react-dom/client', 'vue', 'svelte/store'])
    expect(name).toMatch(isPeer);
  for (const name of [
    '@candlespan/angular',
    '@candlespan/core',
    'reactive',
    'vuex',
    'svelte-check',
    './react/candlespan-chart.ts',
    '@candlespan/react',
  ])
    expect(name).not.toMatch(isPeer);
});

test('what is built has one name each, and each name is built', () => {
  const built = globSync((packaging as { entry: string[] }).entry, { cwd: root }).map((path) =>
    path.replaceAll('\\', '/'),
  );
  const named = entries
    .flatMap(({ source }) => globSync(source, { cwd: root }))
    .map((path) => path.replaceAll('\\', '/'));
  expect(named.sort()).toEqual(built.sort());
});

/** The files as a map, and the result as lines. */
const cutOf = (files: Record<string, string>) =>
  Object.fromEntries(
    [...cut(new Map(Object.entries(files)))].map(([file, { folder, text }]) => [`${folder || 'core'}: ${file}`, text]),
  );
const [button, own] = [`${INTERNAL}/button-1.js`, `${INTERNAL}/catalog-1.js`];

test('a file that only one package needs goes there, and everything else stays in the core', () => {
  const message = 'throw new Error("as in import(\'./volume.js\')")';
  expect(
    cutOf({
      'index.js': `import { a } from "./${button}"\n${message}`,
      'indicators.js': `import { a } from "./${button}"\nimport { b } from "./${own}"\nconst later = import("./${own}")`,
      'indicators/math.js': `export { a } from "../${button}"`,
      'drawings.js': `import { h } from "./hit-list.js"`,
      'hit-list.js': '',
      [button]: 'export const a = 1',
      [own]: 'import { a } from "./button-1.js"',
    }),
  ).toEqual({
    'core: index.js': `import { a } from "./${button}"\n${message}`,
    'packages/indicators: indicators.js': `import { a } from "@candlespan/core/${button}"\nimport { b } from "./${own}"\nconst later = import("./${own}")`,
    'packages/indicators: indicators/math.js': `export { a } from "@candlespan/core/${button}"`,
    'packages/drawings: drawings.js': `import { h } from "@candlespan/core/${INTERNAL}/hit-list.js"`,
    'core: hit-list.js': '',
    [`core: ${INTERNAL}/hit-list.js`]: 'export * from "../../hit-list.js"\n',
    [`core: ${button}`]: 'export const a = 1',
    [`packages/indicators: ${own}`]: 'import { a } from "@candlespan/core/' + button + '"',
  });
});

test('types are cut as the code is', () => {
  const types = `${INTERNAL}/types-1.d.ts`;
  const path = types.replace('.d.ts', '.js');
  expect(
    cutOf({
      'index.d.ts': `export { A } from "./${path}";`,
      'indicators.d.ts': `import { A } from "./${path}";`,
      [types]: '',
    }),
  ).toEqual({
    'core: index.d.ts': `export { A } from "./${path}";`,
    'packages/indicators: indicators.d.ts': `import { A } from "@candlespan/core/${path}";`,
    [`core: ${types}`]: '',
  });
});

test('what two packages need is in the core once', () => {
  const undo = `${INTERNAL}/undo-1.js`;
  expect(
    cutOf({
      'compare.js': `import { a } from "./${undo}"`,
      'indicators.js': `import { a } from "./${undo}"`,
      'indicators/math.js': '',
      [undo]: '',
    }),
  ).toEqual({
    'packages/compare: compare.js': `import { a } from "@candlespan/core/${undo}"`,
    'packages/indicators: indicators.js': `import { a } from "@candlespan/core/${undo}"`,
    'packages/indicators: indicators/math.js': '',
    [`core: ${undo}`]: '',
  });
});

test('the core never needs a package that can be left out, nor one of those another one', () => {
  expect(() => cutOf({ 'index.js': 'import { a } from "./indicators.js"', 'indicators.js': '' })).toThrow(
    '@candlespan/indicators has indicators.js, and another package needs it',
  );
  expect(() => cutOf({ 'compare.js': 'import { a } from "./indicators.js"', 'indicators.js': '' })).toThrow(
    '@candlespan/indicators has indicators.js, and another package needs it',
  );
  expect(() => cutOf({ 'other.js': '' })).toThrow('other.js is an entry point of no package');
  expect(() => cutOf({ 'index.js': 'import { a } from "./gone.js"' })).toThrow(
    'index.js needs gone.js, which is not there',
  );
});
