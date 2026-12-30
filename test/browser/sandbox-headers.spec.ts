// Which headers of the page and of the file let a script run, and what the page notices where they do not. The table of docs/sandbox.md.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { startServers, type TestServers } from './sandbox/server.ts';
import type {} from './sandbox/host.ts';

test.use({ ignoreHTTPSErrors: true });

const CSP = 'content-security-policy';
const STRICT = "default-src 'none'; script-src 'self'; connect-src 'self'";
const TYPES = "require-trusted-types-for 'script'";
const COEP = { 'cross-origin-embedder-policy': 'require-corp' };
const ISOLATED = { ...COEP, 'cross-origin-opener-policy': 'same-origin' };
const FOR_ALL = { 'cross-origin-resource-policy': 'cross-origin' };

const headers = {
  none: {},
  strict: { [CSP]: STRICT },
  page: { [CSP]: `${STRICT}; frame-src 'self'` },
  types: { [CSP]: `${STRICT}; frame-src 'self'; ${TYPES}; trusted-types 'none'` },
  isolated: { [CSP]: `${STRICT}; frame-src 'self'`, ...ISOLATED },
  // The port of the other server is not known here.
  both: { [CSP]: `${STRICT}; frame-src https:` },
  bothIsolated: { [CSP]: `${STRICT}; frame-src https:`, ...ISOLATED },
  scripts: { [CSP]: "script-src 'self' 'unsafe-inline'" },
  worker: { [CSP]: "worker-src 'self'" },
  deny: { 'x-frame-options': 'DENY' },
  sameOrigin: { 'x-frame-options': 'SAMEORIGIN' },
  ancestorsNone: { [CSP]: "frame-ancestors 'none'" },
  ancestorsSelf: { [CSP]: "frame-ancestors 'self'" },
  fileTypes: { [CSP]: TYPES },
  fileTypesOurs: { [CSP]: `${TYPES}; trusted-types candlespan` },
  fileTypesNone: { [CSP]: `${TYPES}; trusted-types 'none'` },
  coep: COEP,
  coepForAll: { ...COEP, ...FOR_ALL },
  helmet: {
    ...{
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-resource-policy': 'same-origin',
      'origin-agent-cluster': '?1',
    },
    ...{
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'x-dns-prefetch-control': 'off',
      'x-download-options': 'noopen',
    },
    ...{ 'x-permitted-cross-domain-policies': 'none', 'x-xss-protection': '0' },
  },
};
type Name = keyof typeof headers;

interface Row {
  page: Name;
  file: Name;
  other?: true; // the file is on another host
  opened: string;
  firefox?: string;
}
const rows: Record<string, Row> = {
  'nothing at all': { page: 'none', file: 'none', opened: 'hello' },
  'a strict page without frame-src': { page: 'strict', file: 'none', opened: 'refused' },
  "a strict page with frame-src 'self'": { page: 'page', file: 'none', opened: 'hello' },
  'the same with Trusted Types': { page: 'types', file: 'none', opened: 'hello' },
  'the file has the policy of the page': { page: 'page', file: 'page', opened: 'silent' },
  "the file has script-src 'self' 'unsafe-inline'": { page: 'page', file: 'scripts', opened: 'unusable: worker' },
  "the file has worker-src 'self'": { page: 'page', file: 'worker', opened: 'unusable: worker' },
  'the file has X-Frame-Options: DENY': { page: 'page', file: 'deny', opened: 'silent' },
  'the file has X-Frame-Options: SAMEORIGIN': { page: 'page', file: 'sameOrigin', opened: 'hello' },
  "the file has frame-ancestors 'none'": { page: 'page', file: 'ancestorsNone', opened: 'silent' },
  "the file has frame-ancestors 'self'": { page: 'page', file: 'ancestorsSelf', opened: 'hello' },
  'the file has Trusted Types': { page: 'page', file: 'fileTypes', opened: 'hello' },
  'the file has Trusted Types with our name': { page: 'page', file: 'fileTypesOurs', opened: 'hello' },
  'the file has Trusted Types without our name': { page: 'page', file: 'fileTypesNone', opened: 'unusable: worker' },
  'an isolated page': { page: 'isolated', file: 'none', opened: 'silent' },
  'an isolated page, the file has COEP': { page: 'isolated', file: 'coep', opened: 'hello', firefox: 'silent' },
  'an isolated page, the file has COEP and CORP': { page: 'isolated', file: 'coepForAll', opened: 'hello' },
  'another host that the page allows': { page: 'both', file: 'none', other: true, opened: 'hello' },
  'another host, isolated, the file has COEP': { page: 'bothIsolated', file: 'coep', other: true, opened: 'silent' },
  'another host, isolated, the file has COEP and CORP': {
    page: 'bothIsolated',
    file: 'coepForAll',
    other: true,
    opened: 'hello',
  },
  'the file has the other usual headers of helmet': { page: 'page', file: 'helmet', opened: 'hello' },
};

let servers: TestServers;
test.beforeAll(async () => void (servers = await startServers(headers)));
test.afterAll(() => servers.close());

test('each pair of headers', async ({ context, browserName }) => {
  const left = Object.entries(rows);
  const found: Record<string, string> = {};
  const work = async () => {
    const page = await context.newPage();
    for (let next = left.shift(); next; next = left.shift()) {
      const [name, { page: on, file, other }] = next;
      await page.goto(`${servers.page}/case/${on}/host.html`);
      await page.waitForFunction(() => Boolean(window.sandboxHost));
      found[name] = await page.evaluate(
        (url) => window.sandboxHost.open(url),
        `${other ? servers.other : servers.page}/case/${file}/sandbox.html`,
      );
    }
    await page.close();
  };
  // Those that stay silent take 2.5 s each.
  await Promise.all([work(), work(), work(), work(), work()]);
  const wanted = Object.entries(rows).map(([name, { opened, firefox }]) => [
    name,
    (browserName === 'firefox' && firefox) || opened,
  ]);
  expect(found).toEqual(Object.fromEntries(wanted));
});

test('the lines of docs/sandbox.md for the console say what is there', async ({ page }) => {
  const docs = readFileSync(new URL('../../docs/sandbox.md', import.meta.url), 'utf8');
  const lines = /```ts\n(const frame[^`]*)```/.exec(docs)![1]!;
  const sayOn = async (on: Name, file: Name) => {
    await page.goto(`${servers.page}/case/${on}/host.html`);
    const [message] = await Promise.all([
      page.waitForEvent('console', (message) => /^(hello|unusable)/.test(message.text())),
      page.evaluate(lines.replace('/sandbox.html', `${servers.page}/case/${file}/sandbox.html`)),
    ]);
    return message.text().trim();
  };
  expect(await sayOn('page', 'none')).toBe('hello');
  expect(await sayOn('page', 'worker')).toBe('unusable worker');
});
