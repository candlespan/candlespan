import { expect, test } from 'vitest';
import { customButton } from '../../src/custom-button.ts';

const button = (options: object) => () =>
  customButton({ name: 'help', label: 'Help', onPress() {}, ...options } as never);

test.each([
  [{ name: '' }, 'customButton: "name" must be a text'],
  [{ label: ' ' }, 'customButton "help": "label" must be a text, also for a button with only an icon'],
  [{ icon: '<svg>' }, 'customButton "help": "icon" must be the "d" of an SVG path'],
  [{ iconOnly: true }, 'customButton "help": "iconOnly" needs an "icon"'],
  [{ onPress: undefined }, 'customButton "help": "onPress" must be a function'],
  [{ place: 'side' }, 'customButton "help": "place" must be "top", "end" or an element of the page, got "side"'],
  [{ look: 'big' }, 'customButton "help": "look" must be "quiet" or "primary", got "big"'],
  [{ pressed: 'yes' }, 'customButton "help": "pressed" must be true or false'],
  [{ disabled: 1 }, 'customButton "help": "disabled" must be true or false'],
  [{ onClick() {} }, 'customButton "help": unknown option "onClick"'],
])('%o is a TypeError', (options, message) => {
  expect(button(options)).toThrow(new TypeError(message));
});

test('undefined is the default', () => {
  const options = {
    icon: undefined,
    iconOnly: undefined,
    place: undefined,
    look: undefined,
    disabled: undefined,
    pressed: undefined,
  };
  expect(button(options)().name).toBe('help');
});
