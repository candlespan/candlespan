import { shielded } from '../../controls/element.ts';
import { isObject } from '../../tell-page.ts';
import { fromMonaco } from './from-monaco.ts';
import type { MonacoReady, PaneColors, ToMonaco } from './messages.ts';
import type { TextPane, TextPaneEvents } from './text-pane.ts';

export interface MonacoStart {
  /** The `index.html` of the folder, on the origin of the page. */
  readonly url: string;
  readonly title: string;
  readonly language: string;
  readonly colors: PaneColors;
  readonly dark: boolean;
}

export interface MonacoEvents extends TextPaneEvents {
  /** It stands there and waits for a text. Again if the browser has loaded the frame anew. */
  opened(): void;
  failed(reason: string): void;
}

/**
 * Monaco in a frame of its own origin, so its styles, its keys and its memory are not those of the page. No code of a trader runs in it:
 * it shows a text, and its policy allows nothing but its own files. Throws for a file on another origin.
 */
export function monacoFrame(
  host: HTMLElement,
  { url, title, ...look }: MonacoStart,
  events: MonacoEvents,
): TextPane & { readonly element: HTMLIFrameElement } {
  const page = host.ownerDocument.defaultView!;
  const { origin } = page.location;
  if (new URL(url, page.document.baseURI).origin !== origin) {
    throw new TypeError(`"monaco" has to come from the origin of the page: ${url}`);
  }
  let { colors, dark } = look;
  const element = shielded(
    host,
    'iframe',
    { display: 'block', position: 'absolute', inset: '0', width: '100%', height: '100%', border: '0' },
    { title, 'data-part': 'monaco' },
  );
  // After its first word the frame is only heard through this, so nobody else can speak for it.
  let port: MessagePort | undefined;
  /** The marks in the frame, as JSON. */
  let marked = '[]';
  const send = (message: ToMonaco) => port?.postMessage(message);

  const open = async () => {
    const { GLOBALS, SDK } = await import('./sdk-text.ts');
    const { port1, port2 } = new MessageChannel();
    port?.close();
    port = port1;
    port.onmessage = ({ data }) => hear(data);
    const message: ToMonaco = {
      type: 'open',
      messages: 1,
      language: look.language,
      colors,
      dark,
      types: { script: SDK, globals: GLOBALS },
    };
    element.contentWindow?.postMessage(message, origin, [port2]);
  };
  const hear = (given: unknown) => {
    const message = fromMonaco(given);
    // Not left out in silence: it could have been a text. The plain field has the last one.
    if (!message) {
      return events.failed('the file of "monaco" sent what is no message, or too much');
    }
    switch (message.type) {
      case 'opened':
        return events.opened();
      case 'changed':
        return events.changed(message.textId, message.text);
      case 'checked':
        return events.checked(message.textId, message.marks);
      case 'save':
        return events.save(message.textId, message.text);
      case 'failed':
        return events.failed(message.reason);
    }
  };
  /** The frame has been loaded, the first time or anew. */
  const onReady = ({ source, origin: from, data }: MessageEvent<unknown>) => {
    if (
      source !== element.contentWindow ||
      from !== origin ||
      !isObject(data) ||
      (data as MonacoReady).type !== 'ready'
    ) {
      return;
    }
    void open().catch((cause: unknown) => events.failed(String(cause)));
  };
  page.addEventListener('message', onReady);
  element.src = url;
  return {
    element,
    show(source) {
      marked = '[]';
      send({ type: 'show', ...source });
    },
    mark(marks) {
      // Monaco answers new marks with a new check, and that comes back here.
      const now = JSON.stringify(marks);
      if (now === marked) {
        return;
      }
      marked = now;
      send({ type: 'mark', marks });
    },
    goTo(line, column) {
      element.focus({ preventScroll: true });
      send({ type: 'go to', line, column });
    },
    insert(text, also) {
      element.focus({ preventScroll: true });
      send({ type: 'insert', text, also });
    },
    focus() {
      element.focus({ preventScroll: true });
      send({ type: 'focus' });
    },
    color(...now) {
      [colors, dark] = now;
      send({ type: 'color', colors, dark });
    },
    close() {
      page.removeEventListener('message', onReady);
      port?.close();
      element.remove();
    },
  };
}
