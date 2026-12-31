import { extname } from 'node:path';
import type { Plugin } from 'vite';
import { monacoFiles } from './monaco-files.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
};

/** Serves the folder below `base` in development, made at the first request, and again after a change of its sources. */
export function serveMonaco(base: string): Plugin {
  let made: ReturnType<typeof monacoFiles> | undefined;
  return {
    name: 'candlespan-monaco',
    configureServer({ middlewares, watcher }) {
      watcher.on('all', (_, path) => {
        if (path.includes('/monaco/')) {
          made = undefined;
        }
      });
      middlewares.use((request, response, next) => {
        const path = request.url!.split('?')[0]!;
        if (!path.startsWith(base)) {
          return next();
        }
        made ??= monacoFiles();
        made.then(
          (files) => {
            const file = files.get(path.slice(base.length));
            if (file === undefined) {
              response.statusCode = 404;
            } else {
              response.setHeader('Content-Type', TYPES[extname(path)] ?? 'application/octet-stream');
            }
            response.end(file);
          },
          (error: unknown) => {
            made = undefined;
            next(error);
          },
        );
      });
    },
  };
}
