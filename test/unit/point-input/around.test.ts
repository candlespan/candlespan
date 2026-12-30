import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Around } from '../../../src/point-input/around.ts';

let page: EventTarget;
beforeEach(() => {
  vi.useFakeTimers();
  page = new EventTarget();
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A popup beside the chart that was opened before the input: it hears of a press before the input does. */
function setup() {
  const popup = { isConnected: true, isOpen: true, matches: () => popup.isOpen };
  const row = {
    querySelectorAll: () => (popup.isOpen ? [popup] : []),
    getRootNode: () => ({ activeElement: null }),
    contains: () => false,
  };
  const close = () => void (popup.isOpen = false);
  page.addEventListener('pointerdown', close, { capture: true });
  const root = Object.assign(new EventTarget(), { focus() {} }) as unknown as HTMLElement;
  const around = new Around({
    root,
    beside: () => [Object.assign(new EventTarget(), row) as unknown as HTMLElement],
    escape() {},
  });
  /** Whether it set no point. */
  const press = () => {
    page.dispatchEvent(new Event('pointerdown'));
    return around.spent();
  };
  return { popup, close, press };
}

test('a popup is open when the input starts: the press that closes it is spent, the next one is not', () => {
  const { press } = setup();
  vi.runAllTimers();
  expect([press(), press()]).toEqual([true, false]);
});

test('a menu whose item has started the input closes with that click: the first press counts', () => {
  const { close, press } = setup();
  close();
  vi.runAllTimers();
  expect(press()).toBe(false);
});

test('a popup that a key has closed since: the first press counts', () => {
  const { close, press } = setup();
  vi.runAllTimers();
  close();
  page.dispatchEvent(new Event('keyup'));
  expect(press()).toBe(false);
});
