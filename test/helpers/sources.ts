// How the architecture tests read the sources.
import { globSync, readFileSync } from 'node:fs';
import { basename, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entries, entryOf, importOf, packages, peersOf } from '../../build/packages.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));

export interface SourceFile {
  path: string;
  text: string;
}

// The examples install the package as a link back to this folder, so node_modules must not be entered.
export const files: SourceFile[] = globSync('**/*.{ts,tsx}', {
  cwd: root,
  exclude: ['**/node_modules/**', '**/dist*/**', '.*/**', 'build/**', 'docs/**', '*.ts'],
}).map((path) => ({ path: path.replaceAll('\\', '/'), text: readFileSync(root + path, 'utf8') }));

export const offenders = (broken: (file: SourceFile) => boolean) => files.filter(broken).map((file) => file.path);

/** The packages that wrap the chart for a framework, by their folder in src/, with what they may import of it: what they name in `peerDependencies`. */
export const wrappers: ReadonlyMap<string, RegExp> = new Map(
  packages.filter((each) => peersOf(each).length).map((each) => [basename(each.folder), importOf(peersOf(each))]),
);

/**
 * The entry points of all packages that are modules, and the TradingView adapter. A module `x` is `src/x.ts` and everything in `src/x/`.
 */
export const modules = [...new Set(entries.map(({ source }) => /^src\/([\w-]+)/.exec(source)![1]!))].filter(
  (name) => name !== 'index' && !wrappers.has(name),
);
export const moduleOf = (path: string, names = modules) =>
  names.find((name) => path === `src/${name}.ts` || path.startsWith(`src/${name}/`));

/** The package that a file of src/ is for: 'indicators', 'layouts', or '' for the core. It is that of the entry point whose module the file belongs to. */
export function packageOf(path: string): string {
  if (/^src\/(run|sandbox)\//.test(path)) {
    return 'scripts'; // Built into the file for the scripts, and no entry points.
  }
  const module = /^src\/([\w-]+)/.exec(path)?.[1];
  const entry = entryOf(path) ?? entries.find(({ source }) => /^src\/([\w-]+)/.exec(source)![1] === module);
  return entry?.owner.folder.replace('packages/', '') ?? '';
}

export function importsOf({ path, text }: SourceFile): { target: string; typeOnly: boolean }[] {
  const statements = text.matchAll(/^(?:import|export)\b(\s+type\b)?(?:[\s\w*{},$]*\bfrom)?\s*['"]([^'"]+)['"]/gm);
  const calls = text.matchAll(/\bimport\(()\s*['"]([^'"]+)['"]/g);
  return [...statements, ...calls].map(([, type, name]) => ({
    target: name!.startsWith('.') ? posix.join(posix.dirname(path), name!) : name!,
    typeOnly: Boolean(type),
  }));
}
