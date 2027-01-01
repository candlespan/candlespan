// Usage: node test/package-apart.ts, after `npm run build`. What a broker has who installs only the core, one who adds indicators,
// and one who takes everything: an empty app with the packed files, its types, and its page in Chromium as plain ES modules. And what
// npm, Node and Vite say of versions that do not fit. Needs no network, and Chromium of Playwright.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { core, entries, importOf, packages, peersOf } from '../build/packages.ts';
import { packed, type Packed } from './helpers/packed.ts';

const folder = realpathSync(mkdtempSync(join(tmpdir(), 'candlespan-apart-')));
const [first, ...others] = packed(folder) as [Packed, ...Packed[]];
const command = (cwd: string, file: string, ...args: string[]) => {
  const { status, stdout, stderr } = spawnSync(file, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });
  return { status, said: stdout + stderr };
};
const works = (cwd: string, file: string, ...args: string[]) => {
  const { status, said } = command(cwd, file, ...args);
  assert.equal(status, 0, `${file} ${args.join(' ')}\n${said}`);
};
const npmInstall = ['install', '--offline', '--no-audit', '--no-fund', '--loglevel=error'];

function emptyApp(name: string, files: Record<string, string>): string {
  const app = join(folder, name);
  mkdirSync(app);
  for (const [path, text] of Object.entries({ 'package.json': '{ "type": "module" }', ...files })) {
    writeFileSync(join(app, path), text);
  }
  return app;
}

const sourcesOf = (file: string) =>
  (JSON.parse(readFileSync(`${file}.map`, 'utf8')) as { sources: string[] }).sources.map((path) =>
    path.slice(path.lastIndexOf('/src/') + 1),
  );
/** Without the folder of the large editor, which is a page of its own and imports nothing of ours. */
const installedFiles = (app: string, kinds: string) =>
  globSync(`node_modules/@candlespan/*/dist/**/*.${kinds}`, { cwd: app, exclude: ['**/scripts/dist/monaco/**'] }).map(
    (path) => join(app, path),
  );

/** Each source is in one file of one package only. Then nothing that is compared by identity can be there twice. */
function checkOneCopy(app: string): void {
  const places = new Map<string, string[]>();
  for (const file of installedFiles(app, 'js.map').map((path) => path.slice(0, -'.map'.length))) {
    for (const source of sourcesOf(file)) {
      places.set(source, [...(places.get(source) ?? []), file]);
    }
  }
  assert.ok(places.has('src/controls/button.ts'), 'the source maps name no source');
  assert.deepEqual(
    [...places].filter(([, files]) => files.length > 1),
    [],
    'sources that are in two files',
  );
}

/** Between packages there is one way: from what can be left out to the internal files of this version of the core. */
function checkImports(app: string): void {
  const wrong = installedFiles(app, '{js,d.ts}').flatMap((file) => {
    const peers = peersOf(packages.find(({ name }) => file.includes(`/node_modules/${name}/`))!);
    const names = [
      ...readFileSync(file, 'utf8').matchAll(/^(?:import|export)\b.* from "([^."][^"]*)"|\bimport\("([^."][^"]*)"/gm),
    ].map(([, name, later]) => (name ?? later)!);
    const isCore = file.includes('/node_modules/@candlespan/core/');
    return names
      .filter(
        (name) =>
          !(peers.length && importOf(peers).test(name)) &&
          (isCore || !name.startsWith(`@candlespan/core/internal/needs-core-${core.version}/`)),
      )
      .map((name) => `${file} -> ${name}`);
  });
  assert.deepEqual(wrong, [], 'imports that nobody has declared');
}

const DATAFEED = `
export const datafeed = {
  resolveSymbol: async (name) => ({ id: name, name, timezone: 'UTC', tickSize: 0.01, intervals: ['1D'] }),
  getBars: async ({ before }) => (before ? [] : Array.from({ length: 200 }, (_, i) => ({ time: Date.UTC(2026, 0, 1) + i * 864e5, open: 100, high: 103, low: 98, close: 101 + (i % 2), volume: 5 }))),
  subscribeBars: () => () => {},
}
`;
const CORE_PAGE = `
import { createChart } from '@candlespan/core'
import { datafeed } from './datafeed.js'
createChart(document.querySelector('#chart'), { symbol: 'DEMO', interval: '1D', datafeed })
`;
const INDICATORS_PAGE = `
import { createChart } from '@candlespan/core'
import { indicators, sma } from '@candlespan/indicators'
import { datafeed } from './datafeed.js'
createChart(document.querySelector('#chart'), { symbol: 'DEMO', interval: '1D', datafeed, modules: [indicators({ available: [sma], initial: [{ id: 'sma' }] })] })
`;
const EVERYTHING_PAGE = `
import { createChart } from '@candlespan/core'
import { alerts } from '@candlespan/alerts'
import { drawings, trendLine } from '@candlespan/drawings'
import { indicators, sma } from '@candlespan/indicators'
import { datafeed } from './datafeed.js'
createChart(document.querySelector('#chart'), { symbol: 'DEMO', interval: '1D', datafeed, modules: [indicators({ available: [sma] }), drawings({ available: [trendLine] }), alerts()] })
`;

/** Every name that the packages have for a page, with its types. */
const typesOf = (owners: string[]) =>
  entries
    .filter(({ owner }) => owners.includes(owner.name))
    .flatMap(({ name }) =>
      name.includes('*') ? [name.replaceAll('*', name.includes('i18n') ? 'pl' : 'ledger')] : [name],
    )
    .map((name, i) => `import * as n${i} from '${name}'\nexport const v${i}: object = n${i}\n`)
    .join('');
const TSCONFIG = JSON.stringify({
  compilerOptions: { strict: true, noEmit: true, target: 'es2022', lib: ['es2022', 'dom', 'dom.iterable'], types: [] },
  files: ['all.ts'],
});

const htmlWith = (imports: Record<string, string>) =>
  `<!doctype html><meta charset="utf-8"><div id="chart" style="height:500px"></div><script type="importmap">${JSON.stringify({ imports })}</script><script type="module" src="/main.js"></script>`;
const CORE_MAP = { '@candlespan/core': '/node_modules/@candlespan/core/dist/index.js' };
const INDICATORS_MAP = {
  ...CORE_MAP,
  '@candlespan/core/internal/': '/node_modules/@candlespan/core/dist/internal/',
  '@candlespan/indicators': '/node_modules/@candlespan/indicators/dist/indicators.js',
};
const EVERYTHING_MAP = {
  ...INDICATORS_MAP,
  '@candlespan/alerts': '/node_modules/@candlespan/alerts/dist/alerts.js',
  '@candlespan/drawings': '/node_modules/@candlespan/drawings/dist/drawings.js',
};

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript' };

/** Opens the page of an app without any build. Returns the files that it has loaded. */
async function open(browser: Browser, app: string, look: (page: Page) => Promise<void>): Promise<string[]> {
  const server = createServer((request, response) => {
    const path = request.url === '/' ? '/index.html' : request.url!;
    const file = join(app, path);
    try {
      if (!file.startsWith(app + sep)) {
        throw new Error(`${path} is outside of the app`);
      }
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/plain' }).end(readFileSync(file));
    } catch {
      response.writeHead(path === '/favicon.ico' ? 204 : 404).end();
    }
  });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const page = await browser.newPage();
  try {
    const errors: string[] = [];
    const loaded: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('response', (response) => {
      const { pathname } = new URL(response.url());
      if (response.status() >= 400) {
        errors.push(`${response.status()} ${pathname}`);
      } else if (pathname.startsWith('/node_modules/')) {
        loaded.push(join(app, pathname));
      }
    });
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    await expect(page.locator('[aria-roledescription=chart]'), errors.join('\n')).toHaveAttribute(
      'aria-label',
      /^DEMO, 1D, 102\.00/,
    );
    await look(page);
    assert.deepEqual(errors, []);
    return loaded;
  } finally {
    await page.close();
    server.close();
  }
}

/** An app with the core and `others`: npm takes them, all types fit, and no source and no file is there twice. */
function appWith(name: string, others: Packed[], files: Record<string, string>): string {
  const app = emptyApp(name, {
    'all.ts': typesOf([core.name, ...others.map((other) => other.name)]),
    'tsconfig.json': TSCONFIG,
    'datafeed.js': DATAFEED,
    ...files,
  });
  works(app, 'npm', ...npmInstall, first.tarball, ...others.map(({ tarball }) => tarball));
  assert.deepEqual(
    globSync('node_modules/**/@candlespan/core/package.json', { cwd: app }),
    ['node_modules/@candlespan/core/package.json'],
    'npm has installed the core twice',
  );
  for (const module of ['esnext', 'nodenext']) {
    const resolution = module === 'nodenext' ? module : 'bundler';
    works(
      app,
      process.execPath,
      resolve('node_modules/typescript/bin/tsc'),
      '-p',
      '.',
      '--module',
      module,
      '--moduleResolution',
      resolution,
    );
  }
  checkImports(app);
  checkOneCopy(app);
  return app;
}

async function checkAlone(browser: Browser): Promise<void> {
  const app = appWith('alone', [], { 'main.js': CORE_PAGE, 'index.html': htmlWith(CORE_MAP) });
  for (const file of installedFiles(app, '{js,d.ts}')) {
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      /from ['"]@candlespan\/(?!core)|\bsrc\/(indicators|drawings)[/.]/,
      `${file} needs what is not installed`,
    );
  }
  for (const file of installedFiles(app, 'js.map')) {
    assert.deepEqual(
      sourcesOf(file.slice(0, -'.map'.length)).filter((path) => /^src\/(indicators|drawings)[/.]/.test(path)),
      [],
      `${file} has code of another package`,
    );
  }
  const loaded = await open(browser, app, async () => {});
  // A file that only exports what others have has no map.
  const sources = loaded.filter((file) => existsSync(`${file}.map`)).flatMap(sourcesOf);
  assert.ok(sources.includes('src/index.ts'), 'the maps do not name what the page has loaded');
  assert.deepEqual(
    sources.filter((path) => path.startsWith('src/wrappers/')),
    [],
    'the page has loaded what is for a framework',
  );
  console.log('ok the core alone: installs, types, needs none of the others, runs');
}

async function checkWithIndicators(browser: Browser): Promise<void> {
  const app = appWith(
    'indicators',
    others.filter(({ name }) => name === '@candlespan/indicators'),
    { 'main.js': INDICATORS_PAGE, 'index.html': htmlWith(INDICATORS_MAP) },
  );
  const loaded = await open(browser, app, (page) =>
    expect(page.locator('[data-part=legend-row]')).toContainText('SMA'),
  );
  console.log(`ok the core with indicators: one copy of each source, ${loaded.length} files in the page`);
}

const withoutPeers = others.filter((each) => !peersOf(each).length);

/** All but those for a framework, which would need it from the network. test/package-install.ts has it. */
async function checkWithEverything(browser: Browser): Promise<void> {
  const app = appWith('everything', withoutPeers, {
    'main.js': EVERYTHING_PAGE,
    'index.html': htmlWith(EVERYTHING_MAP),
  });
  const loaded = await open(browser, app, async (page) => {
    for (const name of ['Indicators', 'Alerts']) {
      await expect(page.getByRole('button', { name, exact: true }).first()).toBeVisible();
    }
  });
  checkLoaded(loaded);
  console.log(
    `ok the core with everything: one copy of each source, ${loaded.length} files in a page with three packages`,
  );
}

function checkLoaded(loaded: string[]): void {
  assert.deepEqual(
    loaded.filter((path, i) => loaded.indexOf(path) !== i),
    [],
    'files that a page loads twice',
  );
  assert.ok(
    loaded.some((path) => path.includes('/@candlespan/core/dist/internal/')),
    'the page has loaded nothing shared',
  );
}

/** Indicators of a release that this core is not from. */
function checkMisfit(): void {
  const next = join(folder, 'next');
  cpSync('packages/indicators', next, { recursive: true });
  for (const path of globSync('{package.json,dist/**/*.{js,d.ts}}', { cwd: next })) {
    const text = readFileSync(join(next, path), 'utf8');
    writeFileSync(
      join(next, path),
      text
        .replaceAll(`needs-core-${core.version}`, 'needs-core-9.9.9')
        .replaceAll(`": "${core.version}"`, '": "9.9.9"'),
    );
  }
  works(next, 'npm', 'pack', '--loglevel=error');
  const misfit = join(next, 'candlespan-indicators-9.9.9.tgz');

  const app = emptyApp('misfit', {
    'main.js': "import { sma } from '@candlespan/indicators'\nconsole.log(sma)",
    'index.html': '<script type="module" src="/main.js"></script>',
  });
  const refused = command(app, 'npm', ...npmInstall, first.tarball, misfit);
  assert.notEqual(refused.status, 0, 'npm has installed versions that do not fit');
  assert.match(refused.said, /peer @candlespan\/core@"9\.9\.9" from @candlespan\/indicators@9\.9\.9/);

  works(app, 'npm', ...npmInstall, '--legacy-peer-deps', first.tarball, misfit);
  for (const args of [['main.js'], [resolve('node_modules/vite/bin/vite.js'), 'build']]) {
    const { status, said } = command(app, process.execPath, ...args);
    assert.notEqual(status, 0, `${args[0]} runs with versions that do not fit`);
    assert.match(said, /needs-core-9\.9\.9\/[^]*@candlespan\/indicators\/dist\//);
  }
  console.log('ok versions that do not fit: npm, Node and Vite name the one that is needed');
}

const browser = await chromium.launch();
try {
  checkMisfit();
  await checkAlone(browser);
  await checkWithIndicators(browser);
  await checkWithEverything(browser);
} finally {
  await browser.close();
  rmSync(folder, { recursive: true });
}
