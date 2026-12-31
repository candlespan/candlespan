// Usage: npm run raise -- 0.1.1: gives all packages this version, also in the lock files and in the addresses of docs/javascript.md. Packages of others can have the old number too,
// so it is not a search and replace.
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

type Manifest = { name?: string; version?: string; peerDependencies?: Record<string, string> };

const isOurs = (name = '') => name.startsWith('@candlespan/');

/** A package.json or a package-lock.json with the new version of what is ours. */
export function raised(text: string, version: string): string {
  const file = JSON.parse(text) as Manifest & { packages?: Record<string, Manifest> };
  for (const [path, each] of [['', file], ...Object.entries(file.packages ?? {})] as [string, Manifest][]) {
    if (each.version && (isOurs(each.name) || isOurs(path.split('node_modules/').at(-1)))) {
      each.version = version;
    }
    for (const name of Object.keys(each.peerDependencies ?? {})) {
      if (isOurs(name)) {
        each.peerDependencies![name] = version;
      }
    }
  }
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** A document with the new version in the addresses of our files on a CDN. */
export const raisedAddresses = (text: string, version: string) =>
  text.replace(/(\/npm\/@candlespan\/[\w-]+@)[\w.-]+/g, `$1${version}`);

if (import.meta.main) {
  const [version = ''] = process.argv.slice(2);
  if (!/^\d+\.\d+\.\d+(-[a-z]+\.\d+)?$/.test(version)) {
    throw new Error('Usage: npm run raise -- 0.1.1');
  }
  const cwd = fileURLToPath(new URL('../', import.meta.url));
  for (const path of globSync(
    ['package.json', 'package-lock.json', 'packages/*/package.json', 'examples/*/package-lock.json'],
    { cwd },
  )) {
    writeFileSync(cwd + path, raised(readFileSync(cwd + path, 'utf8'), version));
  }
  writeFileSync(`${cwd}docs/javascript.md`, raisedAddresses(readFileSync(`${cwd}docs/javascript.md`, 'utf8'), version));
}
