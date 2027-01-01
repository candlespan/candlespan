// Usage: node build/gallery.ts. Writes dist-gallery/, the examples with their code as files for any static host, also below a path of it.
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';
import { addSandbox, besideExamples } from './gallery-scripts.ts';
import { aliases } from './packages.ts';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/** Folders of examples/gallery that the site does not have, neither their pages nor their code. */
export const LEFT_OUT: readonly string[] = [];

/** Empties `folder` first. The website has a plugin of its own. */
export async function buildGallery(folder: string, leftOut = LEFT_OUT, plugins: Plugin[] = []): Promise<void> {
  // A copy, so that nothing of what is left out can get into a file.
  const root = await mkdtemp(join(tmpdir(), 'candlespan-gallery-'));
  try {
    await cp(at('examples/gallery'), root, { recursive: true, filter: (path) => !leftOut.includes(basename(path)) });
    const examples = (await readdir(root, { withFileTypes: true }))
      .filter((each) => each.isDirectory())
      .map(({ name }) => name);
    await build({
      configFile: false,
      logLevel: 'warn',
      root,
      base: './',
      plugins: [...plugins, besideExamples],
      resolve: { alias: aliases(at('')) },
      build: {
        outDir: folder,
        emptyOutDir: true,
        target: 'es2022',
        rolldownOptions: { input: ['.', ...examples].map((name) => join(root, name, 'index.html')) },
      },
    });
    if (examples.includes('script-editor')) {
      await addSandbox(folder);
    }
  } finally {
    await rm(root, { recursive: true });
  }
}

if (import.meta.main) {
  await buildGallery(at('dist-gallery'));
}
