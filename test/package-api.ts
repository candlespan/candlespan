// Usage: node test/package-api.ts, after `npm run build`. Compares the types of every entry point with those in api/, so that nobody changes
// what pages use without seeing it. `npm run api` builds and writes them anew.
import { spawnSync } from 'node:child_process';
import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, posix } from 'node:path';
import { core, packages, type Package } from '../build/packages.ts';
import { apiReport, type ApiEntry } from './helpers/api-report.ts';

/** Of a package, in the order of its package.json. */
const entriesOf = ({ name, folder, exports }: Package): ApiEntry[] =>
  Object.entries(exports).flatMap(([path, entry]) => {
    if (typeof entry === 'string' || path.startsWith('./internal/')) {
      return [];
    }
    const pattern = posix.join(folder, entry.types);
    const [before, after] = pattern.split('*');
    return globSync(pattern)
      .map((file) => file.replaceAll('\\', '/'))
      .sort()
      .map((file) => ({
        name: posix.join(
          name,
          path.replaceAll('*', file.slice(before!.length, after === undefined ? undefined : -after.length)),
        ),
        file,
      }));
  });

const isRenewal = process.argv.includes('--renew');
/** `--comments FOLDER`, for the website: writes the reports with comments there, and compares nothing. Those of api/ have none, so a change of them is one of the API. */
const [, forSite] = /--comments (.+)/.exec(process.argv.slice(2).join(' ')) ?? [];
const fileOf = ({ folder }: Package) => `api/${folder ? basename(folder) : 'core'}.md`;
const inCore = entriesOf(core);
const folder = mkdtempSync(join(tmpdir(), 'candlespan-api-'));
try {
  for (const each of packages) {
    const [path, entries] = [fileOf(each), each === core ? inCore : entriesOf(each)];
    const report = apiReport(each.name, entries, inCore, (file) => readFileSync(file, 'utf8'), forSite !== undefined);
    const now = isRenewal ? path : join(forSite ?? folder, path);
    mkdirSync(dirname(now), { recursive: true });
    writeFileSync(now, report);
    if (isRenewal || forSite || (existsSync(path) && readFileSync(path, 'utf8') === report)) {
      continue;
    }
    process.exitCode = 1;
    const { stdout } = spawnSync(
      'git',
      ['diff', '--no-index', '--no-ext-diff', existsSync(path) ? path : '/dev/null', now],
      { encoding: 'utf8' },
    );
    console.log(
      `FAILED ${path}: the types of ${each.name} are not those that were agreed on.\n${stdout.split('\n').slice(4).join('\n')}`,
    );
  }
  for (const path of globSync('api/*.md').filter(
    (path) => !packages.some((each) => fileOf(each) === path.replaceAll('\\', '/')),
  )) {
    if (isRenewal) {
      rmSync(path);
    } else {
      process.exitCode = 1;
      console.log(`FAILED ${path}: there is no such package`);
    }
  }
} finally {
  rmSync(folder, { recursive: true });
}
console.log(
  process.exitCode
    ? 'If the change is meant: `npm run api`, and commit api/'
    : `${packages.length} packages have the types of api/`,
);
