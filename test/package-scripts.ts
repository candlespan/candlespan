// Usage: node test/package-scripts.ts, after `npm run build`. Copies examples/script-project/ as somebody does who writes a script in an
// IDE, installs what `npm pack` makes, and works in it: types, tests, build, values, and `npm run dev` with a file that changes. Needs no
// network, and Chromium of Playwright.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { packed } from './helpers/packed.ts';

const app = realpathSync(mkdtempSync(join(tmpdir(), 'candlespan-scripts-')));
const script = join(app, 'scripts/trend.ts');

function install(): void {
  cpSync('examples/script-project', app, {
    recursive: true,
    filter: (path) => !/[\\/](node_modules|dist)$/.test(path),
  });
  for (const { name, tarball } of packed(app)) {
    mkdirSync(join(app, 'node_modules', name), { recursive: true });
    execFileSync('tar', ['-xzf', tarball, '-C', join(app, 'node_modules', name), '--strip-components=1']);
  }
  for (const name of ['sucrase', 'typescript', 'vite', '@types']) {
    symlinkSync(resolve('node_modules', name), join(app, 'node_modules', name));
  }
}

function command(line: string): { status: number | null; said: string } {
  const [file, ...args] = line.split(' ');
  const { status, stdout, stderr } = spawnSync(file!, args, {
    cwd: app,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${resolve('node_modules/.bin')}:${process.env.PATH}` },
  });
  return { status, said: stdout + stderr };
}
const works = (line: string) => {
  const { status, said } = command(line);
  assert.equal(status, 0, `${line}\n${said}`);
  return said;
};

async function tryTools(): Promise<void> {
  const good = readFileSync(script, 'utf8');
  works('npm run check');
  works('npm test');
  assert.match(works('npm run build'), /dist\/scripts\.json: Trend/);
  const { scripts } = JSON.parse(readFileSync(join(app, 'dist/scripts.json'), 'utf8')) as {
    scripts: Record<string, unknown>[];
  };
  assert.equal(scripts.length, 1);
  assert.deepEqual([scripts[0]!.id, scripts[0]!.name, scripts[0]!.source], ['script:trend', 'Trend', good]);
  // What "Import" of the editor makes of it.
  const { readScripts } = (await import(
    join(app, 'node_modules/@candlespan/scripts/dist/scripts/files.js')
  )) as typeof import('../src/scripts/files.ts');
  assert.deepEqual(readScripts({ name: 'scripts.json', text: readFileSync(join(app, 'dist/scripts.json'), 'utf8') }), {
    scripts: [{ name: 'Trend', source: good }],
    left: [],
  });
  const lines = works('npm run -s values').trim().split('\n');
  assert.deepEqual([lines.length, lines[0]], [501, 'time,quick,calm']);
  assert.match(lines.at(-1)!, /^2026-[\dTZ:.-]+,\d+\.\d+,\d+\.\d+$/);

  // Each mistake is found where it can be found first, with its place.
  for (const [wrong, line, said] of [
    ['calm(bar.close)', 'npm run check', /scripts\/trend\.ts\(\d+,\d+\): error TS\d+.*'ScriptBar'/],
    ['calm(Date.now())', 'npm run check', /scripts\/trend\.ts\(\d+,\d+\): error TS\d+.*'Date'/],
    ['none', 'node tools/build.ts', /scripts\/trend\.ts:21 ReferenceError: none is not defined/],
  ] as const) {
    writeFileSync(script, good.replace('calm(bar.close)', wrong === 'calm(bar.close)' ? 'calm(bar)' : wrong));
    const found = command(line);
    assert.notEqual(found.status, 0, `${line} with ${wrong}`);
    assert.match(found.said, said);
  }
  writeFileSync(script, good);
}

async function tryPreview(): Promise<void> {
  const good = readFileSync(script, 'utf8');
  const server = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), '--port', '0'], {
    cwd: app,
    env: { ...process.env, NO_COLOR: '1' },
  });
  let terminal = '';
  for (const stream of [server.stdout, server.stderr]) {
    stream.on('data', (text: Buffer) => void (terminal += text));
  }
  const browser = await chromium.launch();
  try {
    await expect.poll(() => terminal, { timeout: 30_000 }).toMatch(/http:\/\/localhost:\d+/);
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(/http:\/\/localhost:\d+\//.exec(terminal)![0]);
    const row = page.locator('[data-part=legend-row]');
    const files = page.getByRole('status', { name: 'Files' });
    await expect(files).toHaveText('trend.ts works: Trend', { timeout: 60_000 });
    await expect(row).toContainText('Trend 10 40');

    // A file that is saved in the IDE is on the chart soon, without a reload.
    await page.evaluate(() => void (document.body.dataset.same = 'page'));
    // Some IDEs empty it first.
    writeFileSync(script, '');
    await setTimeout(10);
    writeFileSync(script, good.replace("name: 'Trend'", "name: 'Other'"));
    await expect(row).toContainText('Other 10 40', { timeout: 10_000 });
    writeFileSync(script, good.replace('calm(bar.close)', 'none'));
    await expect(files).toHaveText('trend.ts:21 ReferenceError: none is not defined');
    await expect.poll(() => terminal).toContain('scripts/trend.ts:21 ReferenceError: none is not defined');
    // The chart keeps the one that worked.
    await expect(row).toContainText('Other 10 40');
    writeFileSync(script, good);
    await expect(row).toContainText('Trend 10 40');
    await expect(page.locator('body')).toHaveAttribute('data-same', 'page');
    assert.deepEqual(errors, []);
  } catch (error) {
    throw new Error(`npm run dev said:\n${terminal}`, { cause: error });
  } finally {
    await browser.close();
    server.kill();
  }
}

try {
  install();
  await tryTools();
  await tryPreview();
  console.log('ok examples/script-project');
} finally {
  rmSync(app, { recursive: true, force: true });
}
