/** Whether `inner` is in `outer`, also through shadow roots. */
export function isInside(outer: Node, inner: Node): boolean {
  let node: Node | undefined = inner;
  while (node && node !== outer) {
    node = node.parentNode ?? (node as Partial<ShadowRoot>).host;
  }
  return node !== undefined;
}

/** For what a page or a module gives to the chart at `root`. */
export const checkAround = (root: HTMLElement) => (element: HTMLElement) => {
  if (isInside(element, root)) {
    throw new TypeError('An element cannot contain the chart it is added to');
  }
};

const CONTROLS = 'button, input, select, textarea, a[href], [contenteditable], [data-scrolls]';

/**
 * Whether an event comes from a button, a field, a link or what is scrolled inside of `root`. Everything else in there acts
 * like the chart.
 */
export function onControl(event: Event, root: HTMLElement): boolean {
  const path = event.composedPath() as Partial<Element>[];
  return path.slice(0, path.indexOf(root)).some((part) => part.matches?.(CONTROLS));
}
