import type { Content } from './content.ts';
import { buttonSettings, type ButtonOptions, type ButtonSettings } from './page-button.ts';

/** What a panel and a dialog of the page have in common. */
export interface ContentOptions {
  /** Translated if the language has it. */
  title: string;
  /** Fills it each time it opens. */
  content: Content;
  /** What opens it. Default: a button with the title. `false`: only your code does. */
  button?: Partial<ButtonOptions> | false | undefined;
  /** CSS pixels. Where there is little room it has all of it. Default: 280 for a panel, 360 for a dialog. */
  width?: number | undefined;
  /** Closing only hides the content, and it goes with the module. Default false. */
  keep?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
}

export interface ContentSettings {
  readonly title: string;
  readonly content: Content;
  readonly button: ButtonSettings | null;
  readonly width: number;
  readonly keep: boolean;
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
}

const KNOWN = ['title', 'content', 'button', 'width', 'keep', 'onOpenChange'];

/** `current` with `changes`, and what follows from both. `more`: the names of further options. Throws for a wrong one. */
export function contentSettings<Options extends ContentOptions>(
  wrong: (reason: string) => TypeError,
  { usualWidth, more = [] }: { usualWidth: number; more?: readonly string[] },
  current: Partial<Options>,
  changes: Partial<Options>,
): { options: Partial<Options>; settings: ContentSettings } {
  if (typeof changes !== 'object' || changes === null) {
    throw wrong('options must be an object');
  }
  const unknown = Object.keys(changes).find((key) => !KNOWN.includes(key) && !more.includes(key));
  if (unknown !== undefined) {
    throw wrong(`unknown option "${unknown}"`);
  }
  const options = { ...current, ...changes };
  const { title, content, button = {}, width = usualWidth, keep = false, onOpenChange } = options;
  if (typeof title !== 'string' || !title.trim()) {
    throw wrong('"title" must be a text');
  }
  if (typeof content !== 'function') {
    throw wrong('"content" must be a function');
  }
  if (typeof width !== 'number' || !(width > 0 && width < Infinity)) {
    throw wrong(`"width" must be a number above 0, got ${String(width)}`);
  }
  if (typeof keep !== 'boolean') {
    throw wrong('"keep" must be true or false');
  }
  if (onOpenChange !== undefined && typeof onOpenChange !== 'function') {
    throw wrong('"onOpenChange" must be a function');
  }
  const inButton = (reason: string) => wrong(`button: ${reason}`);
  const ofButton = button === false ? null : buttonSettings(inButton, { label: title }, button);
  return { options, settings: { title, content, button: ofButton, width, keep, onOpenChange } };
}
