import type { ToFrame } from './messages.ts';

export interface OpenedFrame {
  send(message: ToFrame, port?: MessagePort): void;
  /** False when the page has thrown it out of the document. */
  readonly there: boolean;
  remove(): void;
}

/** `hear` gets what the iframe says, not looked at yet. `refused`: the policy of the page forbids this address. */
export type OpenFrame = (url: string, hear: (message: unknown) => void, refused: () => void) => OpenedFrame;

/** The iframe that the scripts run in. The only part here that knows the DOM. */
export const openFrame: OpenFrame = (url, hear, refused) => {
  const frame = document.createElement('iframe');
  // Both before the address. Without the first one the file would run with the rights of its server.
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.hidden = true;
  const { href } = new URL(url, document.baseURI);

  const onMessage = ({ source, origin, data }: MessageEvent) => {
    // Another origin than 'null': the attribute does not work here. Then nothing may count as an answer.
    if (source && source === frame.contentWindow && origin === 'null') {
      hear(data);
    }
  };
  const onViolation = ({ disposition, effectiveDirective, blockedURI }: SecurityPolicyViolationEvent) => {
    // One that only reports lets it through.
    if (disposition === 'enforce' && effectiveDirective === 'frame-src' && blockedURI && href.startsWith(blockedURI)) {
      refused();
    }
  };
  addEventListener('message', onMessage);
  document.addEventListener('securitypolicyviolation', onViolation);
  frame.src = href;
  document.body.append(frame);

  return {
    // To any origin: that of the iframe is opaque, and has no name.
    send: (message, port) => frame.contentWindow?.postMessage(message, '*', port ? [port] : []),
    get there() {
      return frame.isConnected;
    },
    remove() {
      removeEventListener('message', onMessage);
      document.removeEventListener('securitypolicyviolation', onViolation);
      frame.remove();
    },
  };
};
