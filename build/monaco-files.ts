// Usage: node build/monaco-files.ts. Writes packages/scripts/dist/monaco/, the folder that a broker serves for the large editor of scripts.
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Rolldown } from 'vite';
import { installed } from './installed.ts';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/** What TypeScript knows of browsers, 3 MB that a script does not have: the page brings the types. */
const withoutLibs = {
  name: 'without-libs',
  load: (id: string) => (id.endsWith('/typescript/lib/lib.js') ? 'export const libFileMap = {}' : undefined),
};

/** Each file by its path in the folder. */
export async function monacoFiles(): Promise<ReadonlyMap<string, string | Uint8Array>> {
  const result = await build({
    configFile: false,
    logLevel: 'warn',
    root: at('monaco'),
    base: './',
    plugins: [withoutLibs],
    worker: { format: 'es', plugins: () => [withoutLibs] },
    build: {
      write: false,
      target: 'es2022',
      modulePreload: false,
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 10_000,
    },
  });
  const { output } = result as Rolldown.RolldownOutput;
  return new Map(output.map((file) => [file.fileName, file.type === 'chunk' ? file.code : file.source]));
}

if (import.meta.main) {
  const folder = at('packages/scripts/dist/monaco');
  for (const [path, content] of await monacoFiles()) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), content);
  }
  for (const name of ['LICENSE', 'ThirdPartyNotices.txt']) {
    await cp(installed('monaco-editor', name), join(folder, name));
  }
}
