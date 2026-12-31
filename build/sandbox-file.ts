// Usage: node build/sandbox-file.ts. Writes packages/scripts/dist/sandbox.html, the file that a broker serves for scripts.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { bundle, bundlePart } from './bundle-part.ts';
import { installed } from './installed.ts';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
/** By package. Each of them is in the file, in the part named with it. */
const LICENSES = {
  ses: ['LICENSE', 'LICENSE-aura', 'LICENSE-caja', 'LICENSE-corejs', 'LICENSE-v8'],
  sucrase: ['LICENSE'],
  '@jridgewell/gen-mapping': ['LICENSE'],
  'lines-and-columns': ['LICENSE'],
  'ts-interface-checker': ['LICENSE'],
};

/** Only for tests: entries in place of ours, and no policy. */
export interface FileChanges {
  readonly worker?: string;
  readonly page?: string;
  readonly policy?: false;
}

/** The one file. The policy lets the script of the iframe run, and Workers that it makes, and nothing else. */
export function fileOf(worker: string, compiler: string, page: string, licenses: string, hasPolicy = true): string {
  for (const script of [worker, compiler, page]) {
    if (/<\/script|<!--/i.test(script)) {
      throw new Error('This cannot stand in a script of a page');
    }
  }
  if (/--!?>/.test(licenses)) {
    throw new Error('A license ends the comment that it stands in');
  }
  const hash = createHash('sha256').update(page).digest('base64');
  const policy = `default-src 'none'; script-src 'sha256-${hash}'; worker-src blob:`;
  return `<!doctype html>
<meta charset="utf-8">
${hasPolicy ? `<meta http-equiv="Content-Security-Policy" content="${policy}">\n` : ''}<title>candlespan</title>
<script type="text/plain" id="worker">${worker}</script>
<script type="text/plain" id="compiler">${compiler}</script>
<script>${page}</script>
<!--
In this file are ${Object.keys(LICENSES).join(', ')} from npm, with these licenses:

${licenses}
-->
`;
}

export async function sandboxFile({ worker, page, policy }: FileChanges = {}): Promise<string> {
  const licenses = Object.entries(LICENSES).flatMap(([name, files]) =>
    files.map(async (file) => `${name}\n\n${await readFile(installed(name, file), 'utf8')}`),
  );
  return fileOf(
    await bundlePart(at(worker ?? 'src/sandbox/worker.ts')),
    await bundle(at('src/sandbox/compiler.ts')),
    await bundle(at(page ?? 'src/sandbox/page.ts')),
    (await Promise.all(licenses)).join('\n\n'),
    policy !== false,
  );
}

if (import.meta.main) {
  await writeFile(at('packages/scripts/dist/sandbox.html'), await sandboxFile());
}
