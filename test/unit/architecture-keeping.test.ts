import { expect, test } from 'vitest';
import { files, importsOf, type SourceFile } from '../helpers/sources.ts';

const isKeeping = (path: string) => /^src\/keeping\//.test(path);
const isLayouts = (path: string) => /^src\/layouts(\.ts$|\/)/.test(path);
const isStorage = (path: string) => /^src\/storage(\.ts$|\/)/.test(path);

/** What puts stored texts together knows no page and no chart, and only what stores knows it. */
function forbiddenInKeeping(sources: SourceFile[]): string[] {
  const allowedHere = /^src\/(interval|json|keyed|clock|reason-of|tell-page)\.ts$/;
  const page = /\b(document|window|navigator|HTMLElement|matchMedia|requestAnimationFrame|localStorage)\b/g;
  return sources
    .filter(({ path }) => path.startsWith('src/'))
    .flatMap((file) => {
      const own = isKeeping(file.path);
      const allowed = ({ target, typeOnly }: { target: string; typeOnly: boolean }) =>
        own
          ? isKeeping(target) || allowedHere.test(target) || (typeOnly && /^src\/(types|module-apis)\.ts$/.test(target))
          : !isKeeping(target) || isStorage(file.path) || isLayouts(file.path);
      const imports = importsOf(file)
        .filter((each) => !allowed(each))
        .map(({ target }) => target);
      const words = own ? (file.text.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '').match(page) ?? []) : [];
      return [...imports, ...words].map((found) => `${file.path} -> ${found}`);
    });
}

/** What keeps something in the browser knows no chart, and nothing else touches the storage of the browser. */
function forbiddenInStorage(sources: SourceFile[]): string[] {
  const allowedHere = /^src\/(json|keyed|interval|clock|reason-of|tell-page)\.ts$/;
  const inBrowser = /\b(localStorage|sessionStorage|indexedDB)\b/g;
  const typesHere = /^src\/(types|module-apis|layouts\/types|alerts\/types|indicators\/sets\/stored)\.ts$/;
  return sources
    .filter(({ path }) => path.startsWith('src/'))
    .flatMap((file) => {
      const allowed = ({ target, typeOnly }: { target: string; typeOnly: boolean }) =>
        (typeOnly && target === 'src/scripts/types.ts') ||
        isStorage(target) ||
        isKeeping(target) ||
        allowedHere.test(target) ||
        (typeOnly && typesHere.test(target));
      const found = isStorage(file.path)
        ? importsOf(file)
            .filter((each) => !allowed(each))
            .map(({ target }) => target)
        : (file.text.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '').match(inBrowser) ?? []);
      // What `removeLocalData` does not find would stay on a public computer.
      if (isStorage(file.path) && file.path !== 'src/storage/user.ts' && file.text.includes('candlespan/')) {
        found.push('a key without keysOf');
      }
      return found.map((each) => `${file.path} -> ${each}`);
    });
}

test('what puts stored texts together knows no page and no chart', () => {
  expect(files.some(({ path }) => isKeeping(path))).toBe(true);
  expect(forbiddenInKeeping(files)).toEqual([]);
});

test('the rule for src/keeping/ notices what is forbidden', () => {
  const file = (path: string, ...lines: string[]) => ({ path, text: lines.join('\n') });
  const good = [
    file(
      'src/keeping/a.ts',
      "import { sameJson } from '../json.ts'",
      "import type { Place } from '../types.ts'",
      "import { b } from './b.ts'",
      '// not localStorage',
    ),
    file('src/storage.ts', "export { together } from './keeping/together.ts'"),
    file('src/storage/saved.ts', "import { together } from '../keeping/together.ts'"),
  ];
  expect(forbiddenInKeeping(good)).toEqual([]);
  const bad = [
    file(
      'src/keeping/a.ts',
      "import { same } from '../chart/state-store.ts'",
      "import { theme } from '../types.ts'",
      'localStorage.clear()',
    ),
    file('src/index.ts', "export { together } from './keeping/together.ts'"),
  ];
  expect(forbiddenInKeeping(bad)).toEqual([
    'src/keeping/a.ts -> src/chart/state-store.ts',
    'src/keeping/a.ts -> src/types.ts',
    'src/keeping/a.ts -> localStorage',
    'src/index.ts -> src/keeping/together.ts',
  ]);
});

test('only src/storage/ touches the storage of the browser, and it knows no chart', () => {
  expect(files.some(({ path }) => isStorage(path))).toBe(true);
  expect(forbiddenInStorage(files)).toEqual([]);
});

test('the rule for src/storage/ notices what is forbidden', () => {
  const file = (path: string, ...lines: string[]) => ({ path, text: lines.join('\n') });
  const good = [
    file(
      'src/storage/a.ts',
      "import { sameJson } from '../json.ts'",
      "import type { Place } from '../types.ts'",
      'window.localStorage.clear()',
    ),
    file('src/volume.ts', '// not localStorage'),
  ];
  expect(forbiddenInStorage(good)).toEqual([]);
  const bad = [
    file('src/storage/a.ts', "import { volume } from '../volume.ts'", "import { ChartError } from '../types.ts'"),
    file('src/storage/b.ts', "const key = 'candlespan/all'"),
    file('src/volume.ts', 'sessionStorage.clear()'),
  ];
  expect(forbiddenInStorage(bad)).toEqual([
    'src/storage/a.ts -> src/volume.ts',
    'src/storage/a.ts -> src/types.ts',
    'src/storage/b.ts -> a key without keysOf',
    'src/volume.ts -> sessionStorage',
  ]);
});
