// What the built gallery needs besides its pages when the example with the script editor is in it.
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';
import { installed } from './installed.ts';
import { monacoFiles } from './monaco-files.ts';
import { sandboxFile } from './sandbox-file.ts';

/** In development both files lie at the root of the host, and here the site can lie anywhere. The code beside the example stays as it is. */
export const besideExamples: Plugin = {
  name: 'candlespan-beside-examples',
  enforce: 'pre',
  transform: (code, id) =>
    id.endsWith('/script-editor/main.ts')
      ? code.replace("'/sandbox.html'", "'../sandbox.html'").replace("'/candlespan-monaco/", "'../candlespan-monaco/")
      : undefined,
};

/** After the build. */
export async function addSandbox(folder: string): Promise<void> {
  await writeFile(join(folder, 'sandbox.html'), await sandboxFile());
  for (const [path, content] of await monacoFiles()) {
    const file = join(folder, 'candlespan-monaco', path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  for (const name of ['LICENSE', 'ThirdPartyNotices.txt']) {
    await cp(installed('monaco-editor', name), join(folder, 'candlespan-monaco', name));
  }
}
