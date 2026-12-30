import { expect, test } from 'vitest';
import { entries } from '../../build/packages.ts';
import { files, importsOf, packageOf, type SourceFile } from '../helpers/sources.ts';

/** Only types, which the build puts into the core: how what a storage keeps looks, what the indicators take, and what finds a symbol. */
const TYPES_OF: Readonly<Record<string, readonly string[]>> = {
  storage: [
    ...['src/alerts/types.ts', 'src/indicators/sets/stored.ts', 'src/layouts/types.ts'],
    'src/scripts/types.ts',
  ],
  scripts: ['src/indicators/define.ts', 'src/indicators/later.ts', 'src/indicators/source.ts'],
  script: ['src/indicators/later.ts'],
  tradingview: ['src/symbol-search.ts'],
};

/**
 * No package needs another one, and the core needs none. What several need goes into the internal files of the core, see
 * build/packages.ts, and architecture.test.ts says what that may be.
 */
const acrossPackages = (sources: SourceFile[]) =>
  sources
    .filter(({ path }) => path.startsWith('src/'))
    .flatMap((file) => {
      const own = packageOf(file.path);
      const allowed = ({ target, typeOnly }: { target: string; typeOnly: boolean }) =>
        !target.startsWith('src/') ||
        packageOf(target) === own ||
        (own !== '' && packageOf(target) === '') ||
        (typeOnly && TYPES_OF[/^src\/(\w+)/.exec(file.path)![1]!]?.includes(target));
      return importsOf(file)
        .filter((each) => !allowed(each))
        .map(({ target }) => `${file.path} -> ${target}`);
    });

test('no file of one package imports from another one, but from the core', () => {
  expect(acrossPackages(files)).toEqual([]);
  // Each entry point is in the package that its source belongs to.
  expect(
    entries
      .filter(({ source, owner }) => packageOf(source) !== owner.folder.replace('packages/', ''))
      .map(({ name }) => name),
  ).toEqual([]);
  const file = (path: string, ...lines: string[]) => ({ path, text: lines.join('\n') });
  expect(
    acrossPackages([
      file(
        'src/drawings/bar.ts',
        "import { button } from '../controls/button.ts'",
        "import type { Tool } from './types.ts'",
      ),
      file('src/storage/layouts.ts', "import type { LayoutRow } from '../layouts/types.ts'"),
      file('src/tradingview.ts', "import { a } from './tradingview/adapter.ts'"),
      file('src/volume.ts', "import { a } from './indicators/traded.ts'"),
    ]),
  ).toEqual([]);
  expect(
    acrossPackages([
      file('src/chart/legend.ts', "import type { Alert } from '../alerts/types.ts'"),
      file('src/i18n/pl.ts', "import { pl } from './pl/indicators.ts'"),
      file(
        'src/storage/layouts.ts',
        "import { layoutBook } from '../layouts/book.ts'",
        "import type { LayoutRow } from '../layouts/types.ts'",
      ),
      file('src/events/feeds.ts', "import type { Alert } from '../alerts/types.ts'"),
      file('src/compare/row.ts', "import { sma } from '../indicators/math.ts'"),
    ]),
  ).toEqual([
    'src/chart/legend.ts -> src/alerts/types.ts',
    'src/i18n/pl.ts -> src/i18n/pl/indicators.ts',
    'src/storage/layouts.ts -> src/layouts/book.ts',
    'src/events/feeds.ts -> src/alerts/types.ts',
    'src/compare/row.ts -> src/indicators/math.ts',
  ]);
});
