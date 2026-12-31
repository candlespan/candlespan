import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import { changedLines, changedSince } from '../mutation-changed.ts';

test('changedLines: what a diff adds or changes, and nothing where it only deletes', () => {
  const diff = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -3 +3 @@ export function a() {
-  one
+  two
@@ -9,0 +10,3 @@
+++ counter
+  @@ -1 +1 @@
+  three
@@ -20,2 +22,0 @@
-  four
-  five
diff --git a/src/b/c.ts b/src/b/c.ts
new file mode 100644
--- /dev/null
+++ b/src/b/c.ts
@@ -0,0 +1,2 @@
+six
+seven
`;
  expect(changedLines(diff)).toEqual(['src/a.ts:3-3', 'src/a.ts:10-12', 'src/b/c.ts:1-2']);
  expect(changedLines('')).toEqual([]);
});

/** A repository with one commit of these files, and what makes the next one. */
function repository(files: Record<string, string>) {
  const folder = mkdtempSync(join(tmpdir(), 'candlespan-repository-'));
  onTestFinished(() => rmSync(folder, { recursive: true }));
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=a', '-c', 'user.email=a@example.com', '-c', 'commit.gpgsign=false', ...args],
      { cwd: folder, encoding: 'utf8' },
    );
  const commit = (files: Record<string, string>) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), text);
    }
    git('add', '.');
    git('commit', '-qm', 'files');
  };
  git('init', '-q', '-b', 'main');
  commit(files);
  return { folder, git, commit };
}

const packed =
  "export const one = (a: number) => { return a + 1 }\nexport const text = 'a'\nexport const last = [1,\n  2]\n";
const formatted =
  "export const one = (a: number) => {\n  return a + 1;\n};\nexport const text = 'a';\nexport const last = [1, 2];\n";

test('changedSince: a new format alone is no change', () => {
  const { folder, git, commit } = repository({ 'src/a.ts': packed, 'src/b/c.ts': packed });
  git('switch', '-qc', 'branch');
  commit({ 'src/a.ts': formatted, 'src/b/c.ts': formatted });
  expect(changedSince('main', folder)).toEqual([]);
});

test('changedSince: new braces alone are no change', () => {
  const { folder, git, commit } = repository({
    'src/a.ts': 'export function a(b: number) {\n  for (;;) if (b) return b;\n    else b++;\n}\n',
  });
  git('switch', '-qc', 'branch');
  const braced =
    'export function a(b: number) {\n  for (;;) {\n    if (b) {\n      return b;\n    } else {\n      b++;\n    }\n  }\n}\n';
  commit({ 'src/a.ts': braced });
  expect(changedSince('main', folder)).toEqual([]);
  commit({ 'src/a.ts': braced.replace('b++', 'b--') });
  expect(changedSince('main', folder)).toEqual(['src/a.ts:6-6']);
});

test('changedSince: a line that says something else counts, with its place in the new format', () => {
  const { folder, git, commit } = repository({ 'src/a.ts': packed, 'src/b/c.ts': formatted, 'src/gone.ts': packed });
  git('switch', '-qc', 'branch');
  rmSync(join(folder, 'src/gone.ts'));
  // The operator, a semicolon inside of a text, and a new file. Not what is no code of src/.
  commit({
    'src/a.ts': formatted.replace('a + 1', 'a - 1'),
    'src/b/c.ts': formatted.replace("'a'", "'a;'"),
    'src/new.ts': 'export const b = 1;\n',
    'src/tsconfig.json': '{}\n',
    'test/a.ts': packed,
  });
  // What main got in the meantime is not of the branch.
  git('switch', '-q', 'main');
  commit({ 'src/b/c.ts': formatted.replace('[1, 2]', '[3]') });
  git('switch', '-q', 'branch');
  expect(changedSince('main', folder)).toEqual(['src/a.ts:2-2', 'src/b/c.ts:4-4', 'src/new.ts:1-1']);
});

test('changedSince: lines that only stand further in do not count, and what is around them does', () => {
  const { folder, git, commit } = repository({ 'src/a.ts': 'export function a() {\n  first();\n  second();\n}\n' });
  git('switch', '-qc', 'branch');
  commit({ 'src/a.ts': 'export function a() {\n  if (isOn) {\n    first();\n    second();\n  }\n}\n' });
  expect(changedSince('main', folder)).toEqual(['src/a.ts:2-2', 'src/a.ts:5-5']);
});
