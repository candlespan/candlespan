// Usage: node test/package-angular.ts, after `npm run build`. What the compilers of Angular make of the package: the oldest version
// of each year that it promises, and the newest. Only npm needs the network, the first time.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify, stripVTControlCharacters } from 'node:util';
import { asInApp, copyPackages, linkPackages } from './helpers/app-with-packages.ts';
import { installed, NGC } from './helpers/template-compilers.ts';

const run = promisify(execFile);
const OPTIONS = {
  // Not the types of Angular itself, which ask for more.
  ...{
    declaration: true,
    strict: true,
    exactOptionalPropertyTypes: true,
    experimentalDecorators: true,
    skipLibCheck: true,
  },
  ...{
    target: 'es2022',
    lib: ['es2022', 'dom', 'dom.iterable'],
    types: [],
    module: 'esnext',
    moduleResolution: 'bundler',
    rootDir: '.',
  },
};

/** Everything that Angular writes into the class of a component, by its name. */
const declared = (code: string) =>
  Object.fromEntries(
    [...code.matchAll(/ɵɵngDeclare(Factory|Component)\((\{.*?\})\);/gs)].map(([, kind, text]) => {
      const { version: _, ...rest } = new Function('i0', 'CandlespanChart', `return ${text}`)(
        { ɵɵFactoryTarget: { Component: 'component' } },
        'the class',
      ) as { version: string };
      return [kind, rest];
    }),
  );
const typesOf = (code: string) =>
  code.match(/static ɵ(?:fac|cmp): .*?>;/gs)?.map((each) => each.replace(/[\s"';]/g, ''));

/** `folder` has the compiler, and `core` the `@angular/core` to it. */
async function check(folder: string, core = folder): Promise<void> {
  const at = installed(folder);
  const { version } = JSON.parse(readFileSync(at('@angular/compiler-cli/package.json'), 'utf8')) as { version: string };
  const app = mkdtempSync(join(tmpdir(), 'candlespan-angular-'));
  const ngc = (name: string, files: string[], more = {}) => {
    writeFileSync(
      join(app, `${name}.json`),
      JSON.stringify({
        compilerOptions: { ...OPTIONS, outDir: `out/${name}` },
        files,
        angularCompilerOptions: { strictTemplates: true, ...more },
      }),
    );
    return run(process.execPath, [at(NGC), '-p', `${name}.json`], { cwd: app }).then(
      () => '',
      ({ stdout, stderr }: { stdout: string; stderr: string }) => stripVTControlCharacters(stdout + stderr),
    );
  };
  try {
    copyPackages(app);
    linkPackages(app, ['@angular/core'], join(core, 'node_modules'));
    mkdirSync(join(app, 'src'));
    const files = globSync('test/types/angular/*.ts');
    for (const file of files) writeFileSync(join(app, 'src', basename(file)), asInApp(file));
    const good = files.map((file) => `src/${basename(file)}`).filter((file) => !file.endsWith('mistakes.ts'));
    assert.equal(await ngc('good', good), '');
    // With another version of candlespan nobody could read such declarations.
    for (const each of globSync('out/good/**/*.d.ts', { cwd: app }))
      assert.doesNotMatch(readFileSync(join(app, each), 'utf8'), /@candlespan\/core\/internal\//, each);

    const mistakes = await ngc('mistakes', ['src/mistakes.ts']);
    const found = [...mistakes.matchAll(/mistakes\.ts[:(](\d+)/g)].map(([, line]) => Number(line));
    const wanted = readFileSync(join(app, 'src/mistakes.ts'), 'utf8')
      .split('\n')
      .flatMap((line, i) => (/wrong: /.test(line) ? [i + 1] : []));
    assert.deepEqual(
      [...new Set(found)].sort((a, b) => a - b),
      wanted,
      mistakes,
    );

    // What the build of an app does with a library.
    const file = join(app, 'node_modules/@candlespan/angular/dist/angular.js');
    const { default: linker } = (await import(
      pathToFileURL(at('@angular/compiler-cli/bundles/linker/babel/index.js')).href
    )) as { default: unknown };
    const babel = createRequire(at('@angular/compiler-cli/package.json'))('@babel/core') as {
      transformSync(code: string, options: object): { code: string };
    };
    const linked = babel.transformSync(readFileSync(file, 'utf8'), {
      filename: file,
      configFile: false,
      babelrc: false,
      plugins: [linker],
    }).code;
    assert.match(linked, /ɵɵdefineComponent\(/);
    assert.doesNotMatch(linked, /ɵɵngDeclare/);

    // The declaration in src/angular/candlespan-chart.ts is written by hand.
    writeFileSync(
      join(app, 'src/same.ts'),
      `
      import { Component, input } from '@angular/core'
      import type { ChartOptions, ModuleEntry } from '@candlespan/core'
      @Component({ selector: 'candlespan-chart', template: '', host: { style: 'display: block' } })
      export class CandlespanChart<E extends ModuleEntry = ModuleEntry> {
        readonly options = input.required<ChartOptions<E>>()
      }`,
    );
    assert.equal(await ngc('same', ['src/same.ts'], { compilationMode: 'partial' }), '');
    const same = (ending: string) => readFileSync(join(app, `out/same/src/same.${ending}`), 'utf8');
    const ours = (ending: string) => readFileSync(join(dirname(file), `angular.${ending}`), 'utf8');
    assert.deepEqual(Object.keys(declared(same('js'))), ['Factory', 'Component']);
    assert.deepEqual(declared(ours('js')), declared(same('js')));
    assert.equal(typesOf(same('d.ts'))?.length, 2);
    assert.deepEqual(typesOf(ours('d.ts')), typesOf(same('d.ts')));
    console.log(`ok Angular ${version}: types, mistakes in a template, linked, declared as by its compiler`);
  } catch (error) {
    throw new Error(`Angular ${version}: ${(error as Error).message}`, { cause: error });
  } finally {
    rmSync(app, { recursive: true });
  }
}

await Promise.all([check('test/angular-20'), check('test/angular-21'), check('test/typescript-6', '.')]);
