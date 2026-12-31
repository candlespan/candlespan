// What `npm run dev` adds to Vite: it gives the page the texts of scripts/, tells it about a change, and prints what went wrong.
import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import type { ScriptFile, ScriptReport } from './preview-messages.ts';

export function scriptPreview(): Plugin {
  return {
    name: 'script-preview',
    // An editor can empty a file before it writes it. On Linux the watcher tells only of the first, and the page would keep the empty text.
    config: () => ({ server: { watch: { awaitWriteFinish: { stabilityThreshold: 50, pollInterval: 10 } } } }),
    configureServer({ config, middlewares, watcher, ws }) {
      const folder = join(config.root, 'scripts');
      const isScript = (path: string) => dirname(path) === folder && path.endsWith('.ts');
      const read = (path: string): ScriptFile => ({ file: basename(path), source: readFileSync(path, 'utf8') });

      // The file in which scripts run. It comes as it is, because its rules allow no line that it does not have.
      middlewares.use('/sandbox.html', (_request, response) => {
        const file = fileURLToPath(import.meta.resolve('@candlespan/scripts/sandbox.html'));
        response.setHeader('Content-Type', 'text/html; charset=utf-8').end(readFileSync(file));
      });
      // A script is only a text for the page, never one of its modules.
      middlewares.use('/scripts.json', (_request, response) => {
        const files = readdirSync(folder)
          .map((name) => join(folder, name))
          .filter(isScript);
        response.setHeader('Content-Type', 'application/json').end(JSON.stringify(files.sort().map(read)));
      });

      watcher.on('change', (path) => {
        if (isScript(path)) ws.send('script:changed', read(path));
      });
      for (const event of ['add', 'unlink'] as const) {
        watcher.on(event, (path) => {
          if (isScript(path)) ws.send({ type: 'full-reload' });
        });
      }

      ws.on('script:tried', ({ file, name, problems }: ScriptReport) => {
        const path = `scripts/${basename(file)}`;
        if (!problems.length) config.logger.info(`${path} works: ${plain(name)}`, { timestamp: true });
        for (const { line, column, text } of problems) {
          config.logger.error(`${path}:${line ?? 1}${column === null ? '' : `:${column}`} ${plain(text)}`, {
            timestamp: true,
          });
        }
      });
    },
  };
}

/** A script writes its own errors, and a terminal takes some signs as orders. */
const plain = (text: string) => String(text).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
