// When something from another device may come to the chart: not while the trader drags, types or has a list open.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { pageHere } from '../../../src/storage/page.ts';

type Focus = { closest(selector: string): unknown; shadowRoot?: { activeElement: Focus | null } };
const field: Focus = { closest: (selector) => (selector.includes('textarea') ? {} : null) };
const button: Focus = { closest: () => null };

let page: EventTarget & { activeElement: Focus | null; hidden: boolean };
beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { activeElement: null, hidden: false });
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', new EventTarget());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const send = (type: string, more: Partial<PointerEvent> = {}) => {
  window.dispatchEvent(Object.assign(new Event(type), more));
  vi.runAllTimers();
};
const watched = () => {
  const [seen, run] = [vi.fn<(isSeen: boolean) => void>(), vi.fn<() => void>()];
  const here = pageHere();
  return { seen, run, here, leave: here.watch(seen) };
};

test('it runs at once when nobody uses the page, and one time', () => {
  const { here, run } = watched();
  page.activeElement = button;
  here.whenFree(run);
  expect(run).toHaveBeenCalledTimes(1);
  send('focusout');
  expect(run).toHaveBeenCalledTimes(1);
});

test.each(['pointerup', 'pointercancel'])('during a drag it waits for the last finger, %s', (up) => {
  const { here, run } = watched();
  send('pointerdown', { pointerId: 1, isPrimary: true });
  send('pointerdown', { pointerId: 2, isPrimary: false });
  here.whenFree(run);
  send(up, { pointerId: 1 });
  expect(run).not.toHaveBeenCalled();
  send(up, { pointerId: 2 });
  expect(run).toHaveBeenCalledTimes(1);
});

test('a release that was lost holds it up only until the next press', () => {
  const { here, run } = watched();
  send('pointerdown', { pointerId: 1, isPrimary: true });
  here.whenFree(run);
  send('pointerdown', { pointerId: 7, isPrimary: true });
  send('pointerup', { pointerId: 7 });
  expect(run).toHaveBeenCalledTimes(1);
});

test('while a field has the focus it waits, also for one in a shadow root, and only the newest counts', () => {
  const { here, run } = watched();
  const old = vi.fn<() => void>();
  page.activeElement = { ...button, shadowRoot: { activeElement: field } };
  here.whenFree(old);
  here.whenFree(run);
  send('focusin');
  expect(run).not.toHaveBeenCalled();
  page.activeElement = null;
  send('focusout');
  expect([old.mock.calls.length, run.mock.calls.length]).toEqual([0, 1]);
});

test('it tells when the page is seen and when it goes, and nothing after its end', () => {
  const { here, run, seen, leave } = watched();
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  send('pagehide');
  expect(seen.mock.calls).toEqual([[false], [true], [false]]);
  page.activeElement = field;
  here.whenFree(run);
  leave();
  page.activeElement = null;
  send('focusout');
  send('pagehide');
  expect([run.mock.calls.length, seen.mock.calls.length]).toEqual([0, 3]);
});
