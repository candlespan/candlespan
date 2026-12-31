import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buttonSettings, pageButton, type ButtonSettings } from '../../../src/controls/page-button.ts';
import type { DomElement } from '../../helpers/fake-dom.ts';
import { stubPage } from '../../helpers/stub-page.ts';

let page: ReturnType<typeof stubPage>;
beforeEach(() => void (page = stubPage()));
afterEach(() => vi.unstubAllGlobals());

const ICON = 'M4 4h16';
const settings = (changes: Partial<ButtonSettings> = {}) =>
  buttonSettings((reason) => new TypeError(reason), undefined, { label: 'Help', ...changes });

/** A button, and what happens to its place. A row puts each new one where its kind belongs. */
function setup() {
  const row = page.createElement('div');
  const log: string[] = [];
  const { element, show } = pageButton(
    {
      text: (english) => english,
      addElement(place, added) {
        const own = added as unknown as DomElement;
        log.push(`${String(place)} ${own.dataset.kind ?? 'alone'}`);
        row.append(own);
        return () => {
          log.push('off');
          own.remove();
        };
      },
    },
    () => {},
  );
  return { element: element as unknown as DomElement, show, log };
}

test('a button of another kind gets its place anew, and any other change leaves it where it is', () => {
  const { show, log } = setup();
  show(settings());
  show(settings({ label: 'More help', disabled: true, icon: ICON }));
  expect(log).toEqual(['end word']);
  show(settings({ icon: ICON, iconOnly: true }));
  show(settings({ icon: ICON, iconOnly: true }));
  show(settings({ look: 'primary' }));
  show(settings({ look: 'primary', icon: ICON, iconOnly: true }));
  expect(log.splice(0)).toEqual(['end word', 'off', 'end icon', 'off', 'end alone']);
  show(null);
  show(null);
  expect(log).toEqual(['off']);
});

test('it keeps the focus in its new place, and takes it from nobody', () => {
  const { element, show } = setup();
  const other = page.createElement('button');
  show(settings());
  other.focus();
  show(settings({ look: 'primary' }));
  expect(page.activeElement).toBe(other);
  element.focus();
  show(settings({ place: 'top' }));
  expect(page.activeElement).toBe(element);
});
