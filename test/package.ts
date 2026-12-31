// Usage: node test/package.ts, after `npm run build`. Compiles the type tests as an app that has installed all packages,
// with the oldest TypeScript that the README promises and with ours. Against src/ some errors do not show. Only npm
// needs the network, the first time.
import { execFile, execFileSync, execSync } from 'node:child_process';
import { cpSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { packages, peersOf } from '../build/packages.ts';
import { asInApp, copyPackages, linkPackages } from './helpers/app-with-packages.ts';
import { templateCompilers } from './helpers/template-compilers.ts';

const TESTS = 'test/types';
/** With declarations, as in a package that others install: then every type needs a name that this app can import. */
const OPTIONS = {
  declaration: true,
  emitDeclarationOnly: true,
  strict: true,
  exactOptionalPropertyTypes: true,
  target: 'es2020',
  lib: ['es2020', 'dom', 'dom.iterable'],
  types: [],
  module: 'esnext',
  moduleResolution: 'bundler',
  jsx: 'react-jsx',
};

const run = promisify(execFile);
const OLDEST = 'test/oldest-typescript';
execSync('npm install --no-audit --no-fund', { cwd: OLDEST });

const app = mkdtempSync(join(tmpdir(), 'candlespan-package-'));
let failed = false;
try {
  copyPackages(app);
  linkPackages(app, ['@types', ...packages.flatMap(peersOf)]);

  // Each in a run of its own: whether a type fits can depend on what the compiler has seen before.
  const tests = globSync('{*,declared/*}.{ts,tsx}', { cwd: TESTS });
  for (const folder of ['declared', 'vue', 'svelte']) {
    mkdirSync(join(app, folder));
  }
  for (const test of tests) {
    writeFileSync(join(app, test), asInApp(join(TESTS, test)));
    writeFileSync(join(app, `${test}.json`), JSON.stringify({ compilerOptions: OPTIONS, files: [basename(test)] }));
  }
  // As an app has them that has copied them.
  writeFileSync(join(app, 'css.d.ts'), "declare module '*.css'\n");
  for (const template of globSync('templates/*/*.{ts,tsx}')) {
    cpSync(template, join(app, template));
    writeFileSync(
      join(app, `${template}.json`),
      JSON.stringify({ compilerOptions: OPTIONS, files: [basename(template), '../../css.d.ts'] }),
    );
    tests.push(template);
  }
  const tscOf = (tsc: string, test: string, name: string) => {
    const out = join(app, 'out', name);
    return { out, command: [tsc, '-p', `${test}.json`, '--outDir', out] };
  };
  const runs = [OLDEST, '.'].flatMap((place) => {
    const tsc = resolve(place, 'node_modules/typescript/bin/tsc');
    const version = execFileSync(process.execPath, [tsc, '-v'], { encoding: 'utf8' }).trim();
    return tests.map((test) => ({ test, version, ...tscOf(tsc, test, `${version}-${test}`) }));
  });
  // What a template sees, with the one version that can read it.
  for (const test of globSync('{vue/*.vue,svelte/*.svelte}', { cwd: TESTS })) {
    writeFileSync(join(app, test), asInApp(join(TESTS, test)));
  }
  for (const name of ['vue', 'svelte']) {
    writeFileSync(
      join(app, `${name}.json`),
      JSON.stringify({ compilerOptions: { ...OPTIONS, rootDir: '.' }, include: [name] }),
    );
  }
  const { vue, svelte } = templateCompilers();
  const out = join(app, 'out/vue');
  runs.push({ test: 'vue', version: 'vue-tsc', out, command: [...vue('vue.json'), '--outDir', out] });
  runs.push({
    test: 'svelte',
    version: 'svelte-check',
    out: join(app, 'out/svelte'),
    command: svelte('./svelte.json'),
  });
  const work = async () => {
    for (let next = runs.shift(); next; next = runs.shift()) {
      const { test, version, out, command } = next;
      try {
        await run(process.execPath, command, { cwd: app, encoding: 'utf8' });
        // With another version of candlespan nobody could read such declarations.
        const internal = globSync('**/*.d.ts', { cwd: out }).filter((file) =>
          readFileSync(join(out, file), 'utf8').includes('@candlespan/core/internal/'),
        );
        if (internal.length) {
          throw Object.assign(new Error(), {
            stdout: `an internal file of the core is named in ${internal.join(', ')}`,
          });
        }
        console.log(`ok ${test}, ${version}`);
      } catch (error) {
        failed = true;
        console.log(`FAILED ${test}, ${version}\n${(error as { stdout: string }).stdout}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, work));
} finally {
  rmSync(app, { recursive: true });
}
if (failed) {
  process.exitCode = 1;
}
