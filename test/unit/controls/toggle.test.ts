import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { toggle } from '../../../src/controls/toggle.ts';
import { domGlobals, type DomElement } from '../../helpers/fake-dom.ts';

beforeEach(() => {
  for (const [name, value] of Object.entries(domGlobals())) {
    vi.stubGlobal(name, value);
  }
});
afterEach(() => vi.unstubAllGlobals());

test('an Enter that is held turns a switch once, and the next one turns it back', () => {
  const parent = document.createElement('div');
  const said: boolean[] = [];
  const one = toggle(parent, {}, () => said.push(one.isOn));
  const control = one.control as unknown as DomElement;
  /** As the browser does it: a click comes with each Enter that nobody has stopped. */
  const enter = (repeat: boolean) => control.fire('keydown', { key: 'Enter', repeat }) && control.fire('click');
  for (const repeat of [false, true, true, true]) {
    enter(repeat);
  }
  expect([said, control.getAttribute('aria-checked')]).toEqual([[true], 'true']);
  enter(false);
  expect([said, control.getAttribute('aria-checked')]).toEqual([[true, false], 'false']);
  // The space presses when it goes up, and Tab goes on.
  for (const key of [' ', 'Tab']) {
    expect(control.fire('keydown', { key, repeat: true })).toBe(true);
  }
});
