import { globSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { entries } from '../../build/packages.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));

const all = entries.flatMap(({ name, source }) =>
  globSync(source, { cwd: root }).map((path) => ({ entry: name.replaceAll('*', basename(path, '.ts')), path })),
);

test('every name leads to a source', () => {
  expect(entries.filter(({ source }) => !globSync(source, { cwd: root }).length)).toEqual([]);
  expect(all.map(({ entry }) => entry)).toEqual(
    expect.arrayContaining(['@candlespan/core', '@candlespan/core/i18n/pl', '@candlespan/indicators/math']),
  );
});

for (const { entry, path } of all) {
  test(`importing ${entry} touches no browser global`, async () => {
    // The build of an app, or this compiler, turns what is for Angular into code.
    if (entry === '@candlespan/angular') {
      await import('@angular/compiler');
    }
    expect(typeof window).toBe('undefined');
    expect(Object.keys((await import(root + path)) as object)).not.toEqual([]);
  });
}
