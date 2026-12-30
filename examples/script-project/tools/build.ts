// npm run build: tries each script and writes dist/scripts.json, the one file for a broker and for the editor on its page.
import { createHash } from 'node:crypto';
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { StoredScript } from '@candlespan/scripts/run';
import { tryScript } from './try-script.ts';

const csv = readFileSync('bars.csv', 'utf8');
const scripts: StoredScript[] = [];

for (const file of globSync('scripts/*.ts').sort()) {
  try {
    const { source, program, answer } = tryScript(file, csv);
    const { name, ...definition } = answer.definition;
    scripts.push({
      // Charts are saved with it, so a file that has been given to a broker keeps its name.
      id: `script:${basename(file, '.ts')}`,
      version: 1,
      versionId: createHash('sha256').update(source).digest('hex').slice(0, 16),
      basedOn: null,
      name,
      source,
      program: { ...program, version: 1, definition },
    });
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}

if (!process.exitCode) {
  mkdirSync('dist', { recursive: true });
  writeFileSync('dist/scripts.json', JSON.stringify({ type: 'candlespan scripts', version: 1, scripts }, null, 2));
  console.log(`dist/scripts.json: ${scripts.map(({ name }) => name).join(', ')}`);
}
