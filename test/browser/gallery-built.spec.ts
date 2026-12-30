// The gallery as files, on a host that knows nothing of them, below a path.
import { readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { buildGallery, LEFT_OUT } from '../../build/gallery.ts';
import { field, press, row, SLOW } from './script-editor-setup.ts';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const BELOW = '/some/place/';

let server: Server;
let folder = '';

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const path = new URL(request.url!, 'http://host').pathname;
    const file = path.startsWith(BELOW) ? join(folder, path.slice(BELOW.length)) : null;
    readFile(path.endsWith('/') ? join(file!, 'index.html') : file!).then(
      (content) =>
        response.setHeader('Content-Type', TYPES[extname(path) || '.html'] ?? 'application/octet-stream').end(content),
      () => response.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});
test.afterAll(() => server.close());

/** Its address, and what has gone wrong since. */
async function openBuilt(page: Page, to: string, leftOut?: readonly string[]) {
  await buildGallery(to, leftOut);
  folder = to;
  const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const wrong: string[] = [];
  page.on('pageerror', (error) => void wrong.push(String(error)));
  page.on(
    'response',
    (response) => response.status() >= 400 && !response.url().endsWith('/favicon.ico') && wrong.push(response.url()),
  );
  page.on(
    'request',
    (request) =>
      !new RegExp(`^(${host}${BELOW}|data:|blob:|about:)`).test(request.url()) &&
      !request.url().endsWith('/favicon.ico') &&
      wrong.push(request.url()),
  );
  await page.goto(host + BELOW);
  return wrong;
}
/** Not the chart of the example before, which is there until the next one has come. */
async function chartOf(page: Page, name: string) {
  const url = new RegExp(`/${name}/`);
  await expect.poll(() => page.frame({ url }), name).not.toBeNull();
  // The favorites of the interval menu are a group too.
  return page
    .frame({ url })!
    .locator(':is([role=group][aria-label*="ACME, "], [role=group][aria-label^="My file, "])')
    .first();
}

test('each example runs next to its code, and nothing is there of what is left out', async ({ page }, info) => {
  test.setTimeout(180_000);
  const to = info.outputPath('gallery');
  const wrong = await openBuilt(page, to);
  const names = readdirSync('examples/gallery', { withFileTypes: true }).flatMap((each) =>
    each.isDirectory() && !LEFT_OUT.includes(each.name) ? each.name : [],
  );
  await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(names.length);
  for (const name of names) {
    await page.locator(`nav a[href="#${name}"]`).click();
    await expect(await chartOf(page, name), name).toHaveAttribute('aria-label', /(ACME|My file), \w+, \d/, {
      timeout: 15_000,
    });
    await page.getByRole('tab', { name: 'main.ts' }).click();
    expect(await page.locator('#code').textContent()).toBe(readFileSync(`examples/gallery/${name}/main.ts`, 'utf8'));
  }
  await expect(page.getByRole('link', { name: 'Open alone' })).toHaveAttribute('href', /\/index\.html$/);
  expect(wrong).toEqual([]);

  const files = readdirSync(to, { recursive: true, encoding: 'utf8' }).filter((name) => extname(name) in TYPES);
  expect(files.length).toBeGreaterThan(names.length);
});

test('with the scripts in it too, one runs from there', async ({ page }, info) => {
  test.setTimeout(180_000);
  const wrong = await openBuilt(page, info.outputPath('gallery'), []);
  // Monaco has its own spec. A phone never loads it.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${page.url()}script-editor/index.html`);
  await expect(field(page)).toHaveValue(/export default/, SLOW);
  await press(page, 'Add to chart');
  await expect(row(page, 'Trend')).toHaveText(/\d\.\d\d(, late)?$/, SLOW);
  expect(wrong).toEqual([]);
});
