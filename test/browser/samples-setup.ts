import * as angular from '@angular/core';
import type { Page } from '@playwright/test';
import { compile } from 'svelte/compiler';
import { transformWithOxc } from 'vite';
import * as vue from 'vue';
import { compileScript, parse } from 'vue/compiler-sfc';
import { aliases } from '../../build/packages.ts';
import { documents, samplesOf, type Sample } from '../helpers/documents.ts';

/** The TypeScript in the documents. */
export const samples = documents.flatMap(samplesOf).filter(({ language }) => language === 'ts');

const names = aliases('/');
const sourceOf = (name: string) => names.reduce((path, { find, replacement }) => path.replace(find, replacement), name);

const namesOf = (module: object) =>
  Object.keys(module)
    .filter((name) => /^\w+$/.test(name) && name !== 'default')
    .join(', ');
/** What `import ... from` a framework gives a sample: that of vue-page.ts or angular-page.ts, which our package has there too. */
const FRAMEWORKS = {
  '@angular/core': `export const { ${namesOf(angular)} } = window.angular`,
  vue: `export const { ${namesOf(vue)} } = window.vue`,
  // What the transform leaves for `@Component`.
  decorate:
    'export default (decorators, type) => decorators.reduceRight((given, decorate) => decorate(given) ?? given, type)',
};
/** The TypeScript or JavaScript of a component. One of Svelte has the Svelte of svelte-page.ts. */
const COMPILERS: Record<string, (code: string) => string> = {
  vue: (code) => compileScript(parse(code).descriptor, { id: 'sample', inlineTemplate: true }).content,
  svelte: (code) =>
    compile(code, { generate: 'client' })
      .js.code
      // For a component without runes, as in an app that has one.
      .replace(/^import 'svelte\/internal\/flags\/legacy';$/m, 'await window.svelte.allowLegacy();')
      .replace(/^import 'svelte\/internal\/[\w/-]+';$/gm, '')
      .replace(/^import \* as \$ from 'svelte\/internal\/client';$/m, 'const $ = window.svelte.internal;'),
};

/** Makes the page find a sample. Returns its address. One with JSX takes the React of react-page.ts. */
export async function serve(page: Page, { path, line, language, code }: Sample): Promise<string> {
  const url = `/samples/${path}.${line}.js`;
  const body = (
    await transformWithOxc(COMPILERS[language]?.(code) ?? code, `${line}.${COMPILERS[language] ? 'ts' : language}`, {
      jsx: { runtime: 'classic', pragma: 'window.react.createElement' },
      decorator: { legacy: true },
    })
  ).code
    .replace(/(["'])\.\/datafeed\1/g, "'/examples/react/src/datafeed.ts'")
    .replace(/(["'])(vue|@angular\/core)\1/g, "'/samples/$2.js'")
    .replace('@oxc-project/runtime/helpers/decorate', '/samples/decorate.js')
    .replace(/(["'])candlespan-module-high-low\1/g, "'/examples/modules/high-low.ts'")
    .replace(/(["'])(@?candlespan(?:\/[\w/-]+)?)\1/g, (_, _quote, name: string) => `'${sourceOf(name)}'`);
  for (const [name, body] of Object.entries(FRAMEWORKS)) {
    await page.route(`**/samples/${name}.js`, (route) => route.fulfill({ contentType: 'text/javascript', body }));
  }
  await page.route(`**${url}`, (route) => route.fulfill({ contentType: 'text/javascript', body }));
  return url;
}
