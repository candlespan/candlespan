import type { FromMonaco, MonacoReady, ToMonaco } from '../src/scripts/editor/messages.ts';

/** The words of Monaco, by language. English is in it. */
const words = new Map(Object.entries(import.meta.glob('../node_modules/monaco-editor/esm/vs/nls/lang/*.js')));
function wordsOf(language: string): Promise<unknown> | undefined {
  const [short] = language.toLowerCase().split('-');
  const found = [language.toLowerCase(), short, { pt: 'pt-br', zh: 'zh-cn' }[short!]].map((name) =>
    words.get(`../node_modules/monaco-editor/esm/vs/nls/lang/${name}.js`),
  );
  const load = found.find((each) => each);
  return typeof load === 'function' ? load() : undefined;
}

type Hear = (message: ToMonaco) => void;

async function open(message: Extract<ToMonaco, { type: 'open' }>, tell: (message: FromMonaco) => void): Promise<Hear> {
  document.documentElement.lang = message.language;
  // Monaco reads them when it is loaded.
  await wordsOf(message.language);
  const { openEditor } = await import('./editor.ts');
  return openEditor(document.getElementById('editor')!, message, tell);
}

// Opened by itself it is an empty page, and so it is in a page of another origin.
if (parent !== window) {
  const onOpen = ({ source, origin, data, ports: [port] }: MessageEvent<ToMonaco>) => {
    if (source !== parent || origin !== location.origin || data.type !== 'open' || !port) {
      return;
    }
    removeEventListener('message', onOpen);
    const tell = (message: FromMonaco) => port.postMessage(message);
    open(data, tell).then(
      (hear) => {
        port.onmessage = (event: MessageEvent<ToMonaco>) => hear(event.data);
        tell({ type: 'opened' });
      },
      (error: unknown) => tell({ type: 'failed', reason: String(error) }),
    );
  };
  addEventListener('message', onOpen);
  parent.postMessage({ type: 'ready' } satisfies MonacoReady, location.origin);
}
