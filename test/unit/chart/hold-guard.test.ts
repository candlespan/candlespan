import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { watchHold } from '../../../src/chart/hold-guard.ts';

let ends: (() => void)[] = [];
beforeEach(() => {
  const page = new EventTarget();
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
  vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
});
afterEach(() => {
  for (const end of ends) {
    end();
  }
  ends = [];
  vi.unstubAllGlobals();
});

/** What was cancelled, by name. A `state` is an input that was taken, without one it is a hold. */
function setup() {
  const heard: string[] = [];
  return {
    heard,
    watch(name: string, state?: { isPressed: boolean; leaves: boolean }) {
      const end = watchHold(
        (reason) => {
          heard.push(`${name} ${reason}`);
          end();
        },
        state && { grabs: () => state.isPressed, leaves: () => state.leaves },
      );
      ends.push(end);
      return end;
    },
  };
}

/** Whether the page hears of it. */
const press = (key = 'Escape', repeat = false) =>
  window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key, repeat }));

test('Escape is for what is held in one chart before an input that waits in another one', () => {
  const { heard, watch } = setup();
  watch('A', { isPressed: false, leaves: false });
  watch('B');
  expect([press(), heard.splice(0)]).toEqual([false, ['B escape']]);
  expect([press(), heard]).toEqual([false, ['A escape']]);
});

test('an input with something pressed goes before one that waits, wherever the focus is', () => {
  const { heard, watch } = setup();
  watch('A', { isPressed: false, leaves: false });
  watch('B', { isPressed: true, leaves: true });
  expect([press(), heard]).toEqual([false, ['B escape']]);
});

test('two holds of the same kind: the end of one leaves the other in front', () => {
  const { heard, watch } = setup();
  watch('A', { isPressed: false, leaves: false });
  const end = watch('B');
  watch('C');
  end();
  expect([press(), heard]).toEqual([false, ['C escape']]);
});

test('an Escape that has ended the last thing is not for the page until it is pressed anew', () => {
  const { heard, watch } = setup();
  watch('A');
  expect([press(), press('Escape', true), press('Escape', true), heard]).toEqual([false, false, false, ['A escape']]);
  expect([press(), press('Escape', true)]).toEqual([true, true]);
  watch('B');
  press();
  expect([press('a'), press('Escape', true)]).toEqual([true, true]);
});
