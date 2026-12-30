import { expect, test } from 'vitest'
import { changedLines } from '../mutation-changed.ts'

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
`
  expect(changedLines(diff)).toEqual(['src/a.ts:3-3', 'src/a.ts:10-12', 'src/b/c.ts:1-2'])
  expect(changedLines('')).toEqual([])
})
