// What an app has that has installed our packages.
import { cpSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { nameOf, packages } from '../../build/packages.ts';

/** Ours as they were built, without npm. */
export function copyPackages(app: string): void {
  for (const { name, folder } of packages) {
    for (const part of ['dist', 'package.json']) {
      cpSync(join(folder, part), join(app, 'node_modules', name, part), { recursive: true });
    }
  }
}

/** Others, taken from `from`: npm would need the network for them. */
export function linkPackages(app: string, names: readonly string[], from = 'node_modules'): void {
  for (const name of names) {
    const to = join(app, 'node_modules', name);
    mkdirSync(dirname(to), { recursive: true });
    symlinkSync(resolve(from, name), to);
  }
}

/** A file of test/types, with the imports that it has in an app. */
export const asInApp = (path: string) =>
  readFileSync(path, 'utf8')
    .replace(/'(\.\/.+)\.ts'/g, "'$1'")
    .replace(/'(?:\.\.\/)+src\/(.+)\.ts'/g, (_, entry: string) => `'${nameOf(`src/${entry}.ts`)}'`);
