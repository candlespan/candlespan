// The report of the public types: what the build does with its files does not show in it, and what a page can use does.
import { expect, test } from 'vitest';
import { apiReport } from '../helpers/api-report.ts';

const files = {
  'dist/index.d.ts': `import { Bar$1 as Bar, Feed } from "./internal/types-1a2b.js";
/** Makes one. */
export declare function make(feed: Feed, Bar: number): Bar;
export declare function make(): Bar;
export { type Feed };`,
  'dist/internal/types-1a2b.d.ts': `interface Bar$1 {
  /** In UTC. */
  readonly time: number;
}
interface Feed { bars<Bar extends string>(of: Bar): Bar$1[]; }
interface Unused { a: string }
declare class Store {
  /** Ours. */
  private readonly unused: Unused;
  /** The newest. */
  get(): Bar$1;
}
export { Bar$1, Feed, Store };`,
  'packages/more/dist/more.d.ts': `import { Bar$1, Feed, Store } from "@candlespan/core/internal/types-1a2b.js";
import { ReactNode } from "react";
import * as i0 from "@angular/core";
interface Bar { feed: Feed; bar: Bar$1; node: ReactNode }
export declare const more: Bar;
export declare class Box {
  readonly feed: i0.Signal<Feed>;
  static ɵcmp: i0.ɵɵComponentDeclaration<Box>;
}
export type { Feed, Store };`,
};
const core = [{ name: 'core', file: 'dist/index.d.ts' }];
const more = [{ name: 'more', file: 'packages/more/dist/more.d.ts' }];
const reportOf = (entries: typeof core, given: Record<string, string> = files) =>
  apiReport('Types', entries, core, (file) => given[file]!);

test('it has each export and what that is made of, without comments, numbers of the build and what nobody can use', () => {
  expect(reportOf(core)).toBe(`# Types

## core

\`\`\`ts
export interface Feed { bars<Bar extends string>(of: Bar): Bar[]; }
export function make(feed: Feed, Bar: number): Bar;
export function make(): Bar;
// Not exported by core, but part of the types above:
interface Bar {
  readonly time: number;
}
\`\`\`
`);
});

test('for the website it keeps the comments of what is exported, and nothing else changes', () => {
  const texts = [
    apiReport('Types', core, core, (file) => files[file as keyof typeof files], true),
    apiReport('Types', more, core, (file) => files[file as keyof typeof files], true),
  ];
  expect(texts[0]).toContain('/** Makes one. */\nexport function make(feed');
  expect(texts[1]).toContain('export class Store {\n  /** The newest. */\n  get(): Bar;');
  // Of a private field, and of a type that no page can import.
  for (const text of texts) {
    expect(text).not.toMatch(/Ours|In UTC/);
  }
  expect(texts.map((text) => text.replace(/^ *\/\*\*.*\n/gm, ''))).toEqual([reportOf(core), reportOf(more)]);
});

test('another package names what the core exports, and tells two types of one name apart', () => {
  expect(reportOf(more).split('\n').slice(5, -2)).toEqual([
    'export class Box {',
    '  readonly feed: i0.Signal<Feed>;',
    '}',
    "export { Feed } from 'core'",
    'export class Store {',
    '  get(): Bar;',
    '}',
    'export const more: Bar_2;',
    '// Not exported by more, but part of the types above:',
    'interface Bar {',
    '  readonly time: number;',
    '}',
    'interface Bar_2 { feed: Feed; bar: Bar; node: ReactNode }',
  ]);
});

test('files that the build has cut in another way give the same, and another type does not', () => {
  const renamed = Object.fromEntries(
    Object.entries(files).map(([path, text]) => [
      path.replace('1a2b', '9f'),
      text.replaceAll('1a2b', '9f').replaceAll('Bar$1', 'Bar$7'),
    ]),
  );
  for (const entries of [core, more]) {
    expect(reportOf(entries, renamed)).toBe(reportOf(entries));
  }
  const changed = {
    ...files,
    'dist/internal/types-1a2b.d.ts': files['dist/internal/types-1a2b.d.ts'].replace('time: number', 'time: string'),
  };
  expect(reportOf(core, changed)).not.toBe(reportOf(core));
});
