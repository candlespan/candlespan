// Usage: node build/packages.ts, after tsdown. Gives each file of dist/ to the package that has it: what only one package needs goes to
// packages/x/dist/, and everything that several need stays in the core.
import {
  copyFileSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

type Exports = Record<string, string | { types: string; default?: string }>;

export interface Package {
  readonly name: string;
  /** Its folder from the root of the repository. */
  readonly folder: string;
  readonly version: string;
  readonly types?: string;
  readonly exports: Exports;
  readonly peerDependencies?: Readonly<Record<string, string>>;
}

/** The core is the first one. The root of the repository is its folder. */
export const packages: readonly Package[] = ['', ...globSync('packages/*/', { cwd: at('') }).sort()].map((folder) => ({
  ...(JSON.parse(readFileSync(at(join(folder, 'package.json')), 'utf8')) as Omit<Package, 'folder'>),
  folder: folder.replaceAll('\\', '/').replace(/\/$/, ''),
}));
export const core = packages[0]!;

/** What a package needs that is not ours, such as React. Whoever installs it has that already. */
export const peersOf = ({ peerDependencies = {} }: Package): string[] =>
  Object.keys(peerDependencies).filter((name) => name !== core.name);
/** An import of one of these packages, also of a part of it: 'react-dom/client'. */
export const importOf = (names: readonly string[]) => new RegExp(`^(${names.join('|')})($|/)`);
export const isPeer = importOf(packages.flatMap(peersOf));

/** Where the files lie that packages share, below `@candlespan/core/`. The name is what a person reads when versions do not fit. */
export const INTERNAL = `internal/needs-core-${core.version}`;

export interface Entry {
  /** 'src/layouts.ts', or a pattern. */
  readonly source: string;
  /** What a page imports: '@candlespan/layouts/linked'. */
  readonly name: string;
  readonly owner: Package;
}

/** Every entry point with code. */
export const entries: readonly Entry[] = packages.flatMap((owner) =>
  Object.entries(owner.exports).flatMap(([path, entry]) => {
    const file = typeof entry === 'string' ? undefined : entry.default;
    if (!file || path.startsWith('./internal/')) {
      return [];
    }
    return { source: file.replace(/^\.\/dist\/(.+)\.js$/, 'src/$1.ts'), name: posix.join(owner.name, path), owner };
  }),
);

/** For Vite: each name leads to its source, below `root`. */
export const aliases = (root: string) =>
  entries.map(({ name, source }) => ({
    find: new RegExp(`^${name.replaceAll('*', '(.+)')}$`),
    replacement: root + source.replaceAll('*', '$1'),
  }));

const isEntry = (file: string) => !file.startsWith('internal/');
/** Of an entry point: 'indicators/math.d.ts' is made of src/indicators/math.ts. */
const sourceOf = (file: string) => `src/${file.replace(/\.(d\.ts|js)$/, '.ts')}`;

/** Which package has a source or a file of dist/ that is an entry point. An exact name counts before a pattern. */
export function entryOf(source: string): Entry | undefined {
  const fits = ({ source: pattern }: Entry) => {
    const [before, after] = pattern.split('*') as [string, string?];
    return (
      after !== undefined &&
      source.startsWith(before) &&
      source.endsWith(after) &&
      !source.slice(before.length, -after.length).includes('/')
    );
  };
  return entries.find((entry) => entry.source === source) ?? entries.find(fits);
}

/** What a page imports for an entry point: '@candlespan/scripts/i18n/de' for src/i18n/de/scripts.ts. */
export function nameOf(source: string): string {
  const { name, source: pattern } = entryOf(source)!;
  const [before, after = ''] = pattern.split('*') as [string, string?];
  return name.replaceAll('*', source.slice(before.length, source.length - after.length));
}

/** The build writes them with these quotes, and a message to a developer that shows an import has the others. */
const IMPORT = /(\bfrom |\bimport\(|^import )"(\.\.?\/[^"]+)"/gm;
/** An import in a declaration file names the code. */
const targetOf = (file: string, path: string) =>
  posix.join(posix.dirname(file), path).replace(/\.js$/, file.endsWith('.d.ts') ? '.d.ts' : '.js');

/** What becomes of the files of one build: the package of each, by its folder, and its text with the paths between packages. */
export function cut(files: ReadonlyMap<string, string>): Map<string, { folder: string; text: string }> {
  const users = new Map<string, Set<string>>();
  for (const file of files.keys()) {
    if (!isEntry(file)) {
      continue;
    }
    const entry = entryOf(sourceOf(file));
    if (!entry) {
      throw new Error(`${file} is an entry point of no package`);
    }
    // A set also visits what is added on the way.
    const reached = new Set([file]);
    for (const each of reached) {
      if (!files.has(each)) {
        throw new Error(`${file} needs ${each}, which is not there`);
      }
      users.set(each, (users.get(each) ?? new Set()).add(entry.owner.folder));
      for (const [, , path] of files.get(each)!.matchAll(IMPORT)) {
        reached.add(targetOf(each, path!));
      }
    }
  }
  const folderOf = (file: string) => (users.get(file)?.size === 1 ? [...users.get(file)!][0]! : '');
  const result = new Map<string, { folder: string; text: string }>();
  for (const [file, text] of files) {
    const folder = folderOf(file);
    const owner = isEntry(file) ? entryOf(sourceOf(file))!.owner : undefined;
    if (owner && owner.folder !== folder) {
      throw new Error(`${owner.name} has ${file}, and another package needs it`);
    }
    const own = text.replace(IMPORT, (all, start: string, path: string) => {
      const target = targetOf(file, path);
      if (folderOf(target) === folder) {
        return all;
      }
      const shared = isEntry(target) ? `${INTERNAL}/${target}` : target;
      // An import map has no line for an entry point that the page itself does not import, but one for all internal files.
      if (shared !== target) {
        result.set(shared, {
          folder: '',
          text: `export * from "${posix.relative(posix.dirname(shared), target.replace(/\.d\.ts$/, '.js'))}"\n`,
        });
      }
      return `${start}"${core.name}/${shared.replace(/\.d\.ts$/, '.js')}"`;
    });
    result.set(file, { folder, text: own });
  }
  return result;
}

if (import.meta.main) {
  const dist = at('dist');
  const names = globSync('**/*.{js,d.ts}', { cwd: dist }).map((name) => name.replaceAll('\\', '/'));
  const files = cut(new Map(names.map((name) => [name, readFileSync(join(dist, name), 'utf8')])));
  for (const { folder } of packages.slice(1)) {
    rmSync(at(`${folder}/dist`), { recursive: true, force: true });
    copyFileSync(at('LICENSE'), at(`${folder}/LICENSE`));
  }
  for (const [name, { folder, text }] of files) {
    if (!folder && names.includes(name)) {
      continue;
    }
    const to = at(join(folder, 'dist', name));
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, text);
    if (!folder) {
      continue;
    }
    rmSync(join(dist, name));
    if (existsSync(join(dist, `${name}.map`))) {
      renameSync(join(dist, `${name}.map`), `${to}.map`);
    }
  }
  for (const { name, folder } of packages) {
    console.log(`${name}: ${[...files.values()].filter((file) => file.folder === folder).length} files`);
  }
}
