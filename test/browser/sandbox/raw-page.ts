// Stands in the place of the script of the iframe. In the real one no line of a trader runs, so this shows what the policy alone does.
import { runTries, type Order, type Results } from './raw-tries.ts';

declare global {
  interface Window {
    /** Everything that a Worker can try, and then an iframe. */
    rawTries(worker: Order, frame: Order): Promise<{ worker: Results; frame: Results }>;
  }
}

const make = (tag: string, more: object, parent: HTMLElement = document.body) =>
  new Promise<string>((resolve) => {
    const element = Object.assign(document.createElement(tag), more);
    element.onload = () => resolve('loaded');
    element.onerror = () => resolve('threw an event');
    parent.append(element);
  });

function triesOf({ base, udp }: Order): Record<string, () => unknown> {
  const to = (name: string) => base + name;
  return {
    'an image': () => make('img', { src: to('image.png') }),
    'a stylesheet': () => make('link', { rel: 'stylesheet', href: to('sheet.css') }, document.head),
    'url() in CSS': () => {
      const element = document.createElement('div');
      element.style.background = `url(${to('background.png')})`;
      document.body.append(element);
      element.getBoundingClientRect();
    },
    'a font': () => new FontFace('x', `url(${to('font.woff')})`).load(),
    'a script': () => make('script', { src: to('script.js') }, document.head),
    'an iframe': () => make('iframe', { src: to('frame.html') }),
    'a video': () => make('video', { src: to('video.mp4') }),
    prefetch: () => make('link', { rel: 'prefetch', href: to('prefetch.js') }, document.head),
    preload: () => make('link', { rel: 'preload', as: 'fetch', href: to('preload.js') }, document.head),
    fetch: () => fetch(to('fetch')),
    sendBeacon: () => navigator.sendBeacon(to('beacon'), 'x'),
    'a form': () => {
      const form = Object.assign(document.createElement('form'), { action: to('form'), method: 'post' });
      document.body.append(form);
      form.submit();
    },
    'a new window': () => open(to('window.html')),
    WebRTC: async () => {
      const connection = new RTCPeerConnection({ iceServers: [{ urls: `stun:127.0.0.1:${udp}` }] });
      connection.createDataChannel('x');
      await connection.setLocalDescription(await connection.createOffer());
    },
  };
}

window.rawTries = async (order, own) => {
  const worker = new Worker(URL.createObjectURL(new Blob([document.getElementById('worker')!.textContent])));
  const inWorker = new Promise<Results>((resolve, reject) => {
    worker.onmessage = ({ data }) => resolve(data as Results);
    worker.onerror = ({ message }) => reject(new Error(`the Worker does not start: ${message}`));
  });
  worker.postMessage(order);
  const [found, frame] = await Promise.all([inWorker, runTries(triesOf(own))]);
  return { worker: found, frame };
};
parent.postMessage({ is: 'hello' }, '*');
