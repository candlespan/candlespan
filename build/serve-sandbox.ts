import type { Plugin } from 'vite';
import { sandboxFile, type FileChanges } from './sandbox-file.ts';

/** Serves each file at its address in development, made at the first request, and again after a change of any source. */
export function serveSandbox(files: Readonly<Record<string, FileChanges>>): Plugin {
  const made = new Map<string, Promise<string>>();
  return {
    name: 'candlespan-sandbox',
    configureServer({ middlewares, watcher }) {
      watcher.on('all', () => made.clear());
      middlewares.use((request, response, next) => {
        const path = request.url!.split('?')[0]!;
        const changes = Object.hasOwn(files, path) ? files[path] : undefined;
        if (!changes) {
          return next();
        }
        const file = made.get(path) ?? sandboxFile(changes);
        made.set(path, file);
        file.then(
          (text) => response.setHeader('Content-Type', 'text/html; charset=utf-8').end(text),
          (error: unknown) => {
            made.delete(path);
            next(error);
          },
        );
      });
    },
  };
}
