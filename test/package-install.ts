// Usage: node test/package-install.ts, after `npm run build`. Installs what `npm pack` makes of all packages in an empty app, checks that
// nothing is missing in them and imports every entry point in Node, without and with the frameworks. Needs no network.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, globSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { core, packages, peersOf, type Package } from '../build/packages.ts';
import { linkPackages } from './helpers/app-with-packages.ts';
import { packed } from './helpers/packed.ts';

const app = mkdtempSync(join(tmpdir(), 'candlespan-install-'));
const placeOf = (name: string) => join(app, 'node_modules', name);

function install(): void {
  const tarballs = packed(app).map(({ tarball }) => tarball);
  writeFileSync(join(app, 'package.json'), '{}');
  // Without the peers: npm would fetch the frameworks.
  execFileSync(
    'npm',
    ['install', '--offline', '--legacy-peer-deps', '--no-audit', '--no-fund', '--loglevel=error', ...tarballs],
    { cwd: app },
  );
}

/** The names of a package that an app can import. A pattern such as `./i18n/*` stands for every file that fits. */
function entryPoints(name: string): string[] {
  const installed = placeOf(name);
  const { exports } = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')) as Package;
  return Object.entries(exports).flatMap(([path, entry]) => {
    // A file that a server sends as it is.
    if (typeof entry === 'string') {
      assert.ok(existsSync(join(installed, entry)), `there is no ${entry}`);
      return [];
    }
    const { types, default: code } = entry;
    // Types alone, for an IDE.
    if (code === undefined) {
      assert.ok(existsSync(join(installed, types)), `there is no ${types}`);
      return [];
    }
    // For the other packages, and no name for a page.
    if (path.startsWith('./internal/')) {
      return [];
    }
    const [start, end] = join(code).split('*') as [string, string?];
    const names =
      end === undefined
        ? ['']
        : globSync(code, { cwd: installed }).map((file) => file.slice(start.length, -end.length));
    assert.ok(names.length, `no file fits ${code}`);
    for (const each of names) {
      assert.ok(existsSync(join(installed, types.replaceAll('*', each))), `${path} has no ${types}`);
    }
    return names.map((each) => join(name, path.replaceAll('*', each)));
  });
}

/** Every link in a document that leads to nothing. */
function deadLinks(installed: string): string[] {
  return globSync(['*.md', 'docs/*.md', 'examples/*.md', 'templates/*/*.md'], { cwd: installed }).flatMap((name) => {
    const targets = readFileSync(join(installed, name), 'utf8').matchAll(/\]\((?!https:)([^)#]+)[^)]*\)/g);
    return [...targets]
      .map(([, path]) => join(installed, dirname(name), path!))
      .filter((path) => relative(installed, path).startsWith('..') || !existsSync(path))
      .map((path) => `${name} -> ${relative(installed, path)}`);
  });
}

/** Every relative path and source map in a declaration file that leads to nothing. */
function deadEnds(installed: string): string[] {
  const dist = join(installed, 'dist');
  const declarations = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((name) =>
    name.endsWith('.d.ts'),
  );
  return declarations.flatMap((name) => {
    const targets = readFileSync(join(dist, name), 'utf8').matchAll(/['"](\.\.?\/[^'"]+)['"]|sourceMappingURL=(\S+)/g);
    return [...targets]
      .map(([, path, map]) => (path ?? map)!)
      .filter((path) => !existsSync(join(dist, dirname(name), path.replace(/\.js$/, '.d.ts'))))
      .map((path) => `${name} -> ${path}`);
  });
}

const IMPORT = `
  if (process.argv[1] === '@candlespan/angular') await import('@angular/compiler').catch(() => {})
  const touched = []
  for (const name of ['window', 'document']) {
    // Vue and Svelte look for them themselves, to know whether they are on a server.
    const isOurs = () => !/node_modules\\/(?!@candlespan\\/)/.test(new Error().stack.split('\\n')[3])
    Object.defineProperty(globalThis, name, { get: () => void (isOurs() && touched.push(name)) })
  }
  const module = await import(process.argv[1])
  if (touched.length) throw new Error('importing it touches ' + touched.join(', '))
  if (!Object.keys(module).length) throw new Error('it exports nothing')
`;

/** Imports it in a new Node, which has no DOM. Returns why that failed, or nothing. */
function errorOf(name: string): string {
  const { status, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', IMPORT, name], {
    cwd: app,
    encoding: 'utf8',
  });
  return status === 0 ? '' : stderr || `Node ended with ${status}`;
}

try {
  install();
  const parts = ['LICENSE', 'README.md', 'dist', 'package.json'];
  assert.deepEqual(
    readdirSync(placeOf(core.name)).sort(),
    ['CHANGELOG.md', ...parts.slice(0, 3), 'docs', 'examples', 'package.json', 'templates'],
    'what is in the core',
  );
  for (const { name, types, exports } of packages) {
    // Sites such as npm.io read only this one to say that a package has types.
    const root = exports['.'];
    assert.equal(types, typeof root === 'object' ? root.types : undefined, `"types" of ${name}`);
    if (name !== core.name) {
      assert.deepEqual(readdirSync(placeOf(name)).sort(), parts, `what is in ${name}`);
    }
    assert.deepEqual(deadLinks(placeOf(name)), [], `documents of ${name} point to files that are not in it`);
    assert.deepEqual(deadEnds(placeOf(name)), [], `declaration files of ${name} point to files that are not in it`);
  }
  for (const file of ['sandbox.html', 'monaco/index.html', 'monaco/LICENSE', 'monaco/ThirdPartyNotices.txt']) {
    assert.ok(existsSync(join(placeOf('@candlespan/scripts'), 'dist', file)), `${file} is not in the scripts`);
  }
  const entries = packages.flatMap((each) => entryPoints(each.name).map((name) => ({ name, peers: peersOf(each) })));
  for (const { name, peers } of entries) {
    const error = errorOf(name);
    if (peers.length) {
      assert.match(
        error,
        new RegExp(`Cannot find package '(${peers.join('|')})'`),
        `${name} loads without its framework`,
      );
    } else {
      assert.ok(!error, `${name} does not load without a framework\n${error}`);
    }
  }
  // The build of an app, or its compiler, turns what is for Angular into code.
  linkPackages(app, [...packages.flatMap(peersOf), '@angular/compiler']);
  for (const { name, peers } of entries.filter(({ peers }) => peers.length)) {
    const error = errorOf(name);
    assert.ok(!error, `${name} does not load with ${peers.join(' and ')}\n${error}`);
  }
  console.log(`ok installed, ${entries.map(({ name }) => name).join(', ')}`);
} finally {
  rmSync(app, { recursive: true });
}
