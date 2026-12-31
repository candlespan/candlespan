import { globSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path: string) => readFileSync(root + path, 'utf8');

/** These files, and those that they export something from. */
const withExported = (paths: string[], source = read) =>
  paths.flatMap((path) => {
    const exported = [...source(path).matchAll(/^export [^'"]*? from '(\..+)'/gm)].map(([, from]) =>
      posix.join(posix.dirname(path), from!),
    );
    return [path, ...exported];
  });

/** The entry points and the files next to them, and those that they export something from. */
const files = withExported([...globSync('src/*.ts', { cwd: root })].map((path) => path.replaceAll('\\', '/')));

/** The lines of exported types with a `//` at their end. One on a line of its own is a note for us. */
function lost(text: string): string[] {
  let exported = false;
  return text.split('\n').filter((line) => {
    if (/^\w/.test(line)) {
      exported = /^export (interface|type) /.test(line);
    }
    return exported && /^\s*[^\s/].* \/\/ /.test(line);
  });
}

test('what a member of a public type means is in /** */: the build drops //, and no editor of an app would show it', () => {
  expect(files).toEqual(
    expect.arrayContaining(['src/types.ts', 'src/indicators/define.ts', 'src/tradingview/foreign-types.ts']),
  );
  expect([...new Set(files)].flatMap((path) => lost(read(path)).map((line) => `${path}: ${line.trim()}`))).toEqual([]);
});

test('what an entry point exports is read too', () => {
  const sources: Record<string, string> = {
    'src/a.ts': "export type { A } from './types.ts'",
    'src/layouts/x.ts': "export type {\n  X,\n} from './x/y.ts'\nexport { z } from '../z.ts'",
  };
  expect(withExported(Object.keys(sources), (path) => sources[path]!)).toEqual([
    'src/a.ts',
    'src/types.ts',
    'src/layouts/x.ts',
    'src/layouts/x/y.ts',
    'src/z.ts',
  ]);
});

test('the rule notices what is lost, and nothing else', () => {
  const good = [
    '/** A bar. */',
    'export interface Bar {',
    '  // A note for us.',
    '  /** Unix milliseconds. */',
    '  time: number',
    '}',
    'const a = 1 // not exported',
    'interface Own {',
    '  a: 1 // not exported',
    '}',
  ];
  const bad = [
    'export interface Painter { // CSS pixels',
    '  rect(x: number): void // from the left',
    '}',
    'export type Plot =',
    '  | { width: number } // default 1.5',
  ];
  expect(lost(good.join('\n'))).toEqual([]);
  expect(lost(bad.join('\n'))).toEqual([bad[0], bad[1], bad[4]]);
});
