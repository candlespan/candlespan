import { vi } from 'vitest';
import { domGlobals } from './fake-dom.ts';

/** A made-up page around modules with buttons, until `vi.unstubAllGlobals()`. */
export function stubPage() {
  const globals = domGlobals();
  const outside = {
    removeEventListener() {},
    innerWidth: 1000,
    innerHeight: 800,
    window: { dispatchEvent() {}, addEventListener() {}, removeEventListener() {} },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  };
  Object.assign(globals.document, { addEventListener() {}, hidden: false });
  for (const [name, value] of Object.entries({ ...globals, ...outside })) {
    vi.stubGlobal(name, value);
  }
  return globals.document;
}
