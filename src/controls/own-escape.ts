/**
 * Whether a key closes `part`: Escape, but not that of an input method, nor what the content has taken, nor one in a dialog or a popover
 * of the content, which closes by itself.
 */
export function isOwnEscape(part: HTMLElement, event: KeyboardEvent): boolean {
  // Safari ends a word with an Escape that says 229 alone.
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || event.defaultPrevented) {
    return false;
  }
  const path = event.composedPath() as Partial<Element>[];
  // What is around `part` does not count: the chart can be in a dialog of the page. A shadow root has no `matches`.
  return !path.slice(0, path.indexOf(part)).some((each) => each.matches?.('dialog, [popover]'));
}
