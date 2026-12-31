import { afterEach, expect, test, vi } from 'vitest';
import { customDialog } from '../../src/custom-dialog.ts';
import { customPanel } from '../../src/custom-panel.ts';
import type { ModuleChart } from '../../src/module-types.ts';
import type { DomElement } from '../helpers/fake-dom.ts';
import { stubPage } from '../helpers/stub-page.ts';

afterEach(() => void vi.unstubAllGlobals());

const kinds = { customPanel, customDialog };
const make = (kind: string, options: object) => () =>
  kinds[kind as keyof typeof kinds]({ name: 'news', title: 'News', content() {}, ...options } as never);

const both: [options: object, message: string][] = [
  [{ title: ' ' }, '"title" must be a text'],
  [{ content: 'text' }, '"content" must be a function'],
  [{ width: 0 }, '"width" must be a number above 0, got 0'],
  [{ width: NaN }, '"width" must be a number above 0, got NaN'],
  [{ keep: 1 }, '"keep" must be true or false'],
  [{ onOpenChange: true }, '"onOpenChange" must be a function'],
  [{ button: { look: 'big' } }, 'button: "look" must be "quiet" or "primary", got "big"'],
  [{ button: { onPress() {} } }, 'button: unknown option "onPress"'],
  [{ onClose() {} }, 'unknown option "onClose"'],
];
test.each([
  ...Object.keys(kinds).flatMap((kind) => both.map(([options, message]) => [kind, options, message] as const)),
  ['customPanel', { open: 'yes' }, '"open" must be true or false'],
  ['customPanel', { place: 'top' }, '"place" must be "side" or an element of the page'],
  ['customPanel', { beforeClose() {} }, 'unknown option "beforeClose"'],
  ['customDialog', { beforeClose: true }, '"beforeClose" must be a function'],
  ['customDialog', { open: true }, 'unknown option "open"'],
] as const)('%s with %o is a TypeError', (kind, options, message) => {
  expect(make(kind, options)).toThrow(new TypeError(`${kind} "news": ${message}`));
});

test.each(Object.keys(kinds))('%s: without a name a TypeError, and undefined is the default', (kind) => {
  expect(make(kind, { name: '' })).toThrow(new TypeError(`${kind}: "name" must be a text`));
  const options = { button: undefined, width: undefined, keep: undefined, onOpenChange: undefined };
  expect(make(kind, options)().name).toBe('news');
});

/** Open in a dialog of the page, with a field in its content and one in something else that the content has opened. */
function opened(kind: string, inner: { tag: string; popover?: string }) {
  const page = stubPage();
  const around = page.createElement('dialog');
  const field = page.createElement('input');
  const innerField = page.createElement('input');
  const made = make(kind, {
    content(element: unknown) {
      const other = page.createElement(inner.tag);
      if (inner.popover) {
        other.setAttribute('popover', inner.popover);
      }
      other.append(innerField);
      (element as DomElement).append(field, other);
    },
  })();
  const { api } = made.attach({
    addElement: (_: string, element: DomElement) => (around.append(element), () => element.remove()),
    reportError(error: unknown) {
      throw error;
    },
    text: (english: string) => english,
    watch: (listener: (state: object) => void) => (listener({ language: {} }), () => {}),
  } as unknown as ModuleChart) as unknown as { api: { isOpen: boolean; open(): void } };
  api.open();
  const escape = (from: DomElement, values: object = {}, path: object[] = []) => {
    for (let each: DomElement | null = from; each; each = each.parentNode) {
      path.push(each);
    }
    from.fire('keydown', { key: 'Escape', composedPath: () => path, ...values });
    return api.isOpen;
  };
  return { escape, field, innerField };
}

test.each(Object.keys(kinds))('%s: Escape closes it, also in a dialog of the page', (kind) => {
  const { escape, field } = opened(kind, { tag: 'div' });
  expect(escape(field, { key: 'a' })).toBe(true);
  expect(escape(field)).toBe(false);
});

test.each(
  Object.keys(kinds).flatMap((kind) => [
    [kind, 'a dialog', { tag: 'dialog' }] as const,
    [kind, 'a popover', { tag: 'div', popover: 'auto' }] as const,
  ]),
)('%s: Escape in %s that the content has opened leaves it open', (kind, _, inner) => {
  const { escape, innerField } = opened(kind, inner);
  expect(escape(innerField)).toBe(true);
});

test.each(
  Object.keys(kinds).flatMap((kind) => [
    [kind, 'ends a word of an input method', { isComposing: true }] as const,
    [kind, 'ends a word of an input method in Safari', { keyCode: 229 }] as const,
    [kind, 'the content has taken', { defaultPrevented: true }] as const,
  ]),
)('%s: Escape that %s leaves it open', (kind, _, values) => {
  const { escape, field } = opened(kind, { tag: 'div' });
  expect(escape(field, values)).toBe(true);
});

test.each(Object.keys(kinds))('%s: Escape in a shadow root of the content closes it', (kind) => {
  const { escape, field } = opened(kind, { tag: 'div' });
  // What is in the root, and the root itself, which is no element.
  expect(escape(field, {}, [field, {}])).toBe(false);
});
