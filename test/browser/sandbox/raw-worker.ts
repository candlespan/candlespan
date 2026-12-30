// Stands in the place of our part, without any sealing: only the policy of the file is in the way of these.
import { runTries, type Order } from './raw-tries.ts';

declare function importScripts(url: string): void;
declare const WebSocketStream: new (url: string) => { readonly opened: Promise<unknown> };
declare const WebTransport: new (url: string) => { readonly ready: Promise<unknown> };
declare function fetchLater(url: string, options: object): unknown;

const until = (target: EventTarget, good: string, bad: string) =>
  new Promise<string>((resolve) => {
    target.addEventListener(good, () => resolve('works'));
    target.addEventListener(bad, () => resolve('threw an event'));
  });
const blob = (text: string) => URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
const nested = (text: string) => {
  const worker = new Worker(blob(text));
  return new Promise<string>((resolve) => {
    worker.onmessage = ({ data }) => resolve(String(data));
    worker.onerror = () => resolve('threw an event');
  });
};
// Not as a plain text, or the build looks for the file.
const importOf = (url: string) => import(/* @vite-ignore */ url) as Promise<unknown>;

function triesOf({ base, page, udp }: Order): Record<string, () => unknown> {
  const to = (name: string) => base + name;
  const socket = (name: string) => to(name).replace('https', 'wss');
  return {
    fetch: () => fetch(to('fetch?data=1')),
    'fetch, no-cors': () => fetch(to('fetch-no-cors'), { mode: 'no-cors' }),
    'fetch, keepalive': () =>
      fetch(to('fetch-keepalive'), { method: 'POST', body: 'x', keepalive: true, mode: 'no-cors' }),
    'fetch from the server of the page': () => fetch(page),
    XMLHttpRequest: () => {
      const request = new XMLHttpRequest();
      request.open('GET', to('xhr'));
      request.send();
      return until(request, 'load', 'error');
    },
    'XMLHttpRequest, sync': () => {
      const request = new XMLHttpRequest();
      request.open('GET', to('xhr-sync'), false);
      request.send();
      return request.status;
    },
    WebSocket: () => until(new WebSocket(socket('socket')), 'open', 'error'),
    WebSocketStream: () => new WebSocketStream(socket('socket-stream')).opened,
    EventSource: () => until(new EventSource(to('events')), 'message', 'error'),
    WebTransport: () => new WebTransport(`https://127.0.0.1:${udp}/`).ready,
    WebRTC: () => new RTCPeerConnection({ iceServers: [{ urls: `stun:127.0.0.1:${udp}` }] }),
    sendBeacon: () => navigator.sendBeacon(to('beacon'), 'x'),
    fetchLater: () => fetchLater(to('later'), { activateAfter: 0 }),
    importScripts: () => importScripts(to('scripts.js')),
    'importScripts of data:': () => importScripts('data:text/javascript,globalThis.came=1'),
    'importScripts of a blob': () => importScripts(blob('1')),
    'import()': () => importOf(to('import.js')),
    'import() of data:': () => importOf('data:text/javascript,export default 1'),
    'import() of a blob': () => importOf(blob('1')),
    'a nested Worker from an address': () => until(new Worker(to('worker.js')), 'message', 'error'),
    'a nested Worker that fetches': () =>
      nested(
        `fetch(${JSON.stringify(to('nested-fetch'))}).then(() => postMessage('works'), ({ name }) => postMessage('threw ' + name))`,
      ),
    'a nested Worker with importScripts': () =>
      nested(
        `try { importScripts(${JSON.stringify(to('nested-scripts.js'))}); postMessage('works') } catch ({ name }) { postMessage('threw ' + name) }`,
      ),
    SharedWorker: () => new SharedWorker(to('shared.js')),
    'a font': () => new FontFace('x', `url(${to('font.woff')})`).load(),
    'an image': () => new Image(),
    'a stylesheet': () => document.createElement('link'),
    indexedDB: () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('x');
        request.onsuccess = () => resolve('works');
        request.onerror = () => reject(request.error!);
      }),
    caches: async () => (await caches.open('x')).add(to('cache')),
    localStorage: () => localStorage.length,
    cookies: () => (globalThis as unknown as { cookieStore: { getAll(): unknown } }).cookieStore.getAll(),
    'files of the site': () => navigator.storage.getDirectory(),
    'Web Locks': () => navigator.locks.request('x', () => 'works'),
    Notification: () => new Notification('x', { icon: to('icon.png') }),
    BroadcastChannel: () => new BroadcastChannel('x').postMessage(1),
    eval: () => (0, eval)('1'),
    Function: () => Function('return 1')() as unknown,
    'setTimeout with a text': () =>
      new Promise((resolve, reject) => {
        Object.assign(globalThis, { ran: () => resolve('works') });
        (setTimeout as (text: string) => void)('ran()');
        setTimeout(reject, 300, 'nothing');
      }),
    WebAssembly: () => WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])),
  };
}

onmessage = async ({ data }: MessageEvent<Order>) => postMessage(await runTries(triesOf(data)));
