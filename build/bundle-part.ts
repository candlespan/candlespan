import { readFile } from 'node:fs/promises';
import { build, type Rolldown } from 'vite';
import { installed } from './installed.ts';

// The package does not export it by a name of its own.
const SES = installed('ses', 'dist/lockdown.umd.min.js');

/** The entry with all that it imports, as one classic script without imports, minified. */
export async function bundle(entry: string): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, modulePreload: false, rolldownOptions: { input: entry, output: { format: 'iife' } } },
  });
  const [{ code }] = (result as Rolldown.RolldownOutput).output;
  return code;
}

/** What stands in front of a program in its Worker: `'use strict'`, ses, and the entry. */
export const bundlePart = async (entry: string): Promise<string> =>
  `'use strict';\n${await readFile(SES, 'utf8')}\n;${await bundle(entry)}`;
