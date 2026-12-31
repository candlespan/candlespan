export function element<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement | null,
  tag: K,
  style: Partial<CSSStyleDeclaration>,
  attributes: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const child = document.createElement(tag);
  // As the chart has it, also when the page has a rule about every element.
  Object.assign(child.style, { direction: 'inherit', lineHeight: 'inherit' }, style);
  for (const [name, value] of Object.entries(attributes)) {
    child.setAttribute(name, value);
  }
  parent?.append(child);
  return child;
}

/** What a page gives to all its texts must not split a price or turn `1m` into `1M`. Elements with RESET have it anyway. */
export const PLAIN_TEXT: Partial<CSSStyleDeclaration> = {
  textTransform: 'none',
  wordBreak: 'normal',
  lineBreak: 'auto',
  overflowWrap: 'normal',
};

/**
 * Takes back what the rules of the page do to every button, field or `div`. What comes from the element around it is
 * set again, and everything else that a control needs has to follow after this.
 */
export const RESET: Partial<CSSStyleDeclaration> = {
  all: 'initial',
  boxSizing: 'border-box',
  font: 'inherit',
  color: 'inherit',
  colorScheme: 'inherit',
  visibility: 'inherit',
  pointerEvents: 'inherit',
};

/** Under both names: in Safari the reset of the one with the prefix would win. */
export const shadow = (value: string): Partial<CSSStyleDeclaration> => ({ boxShadow: value, webkitBoxShadow: value });

/** An element that the rules of the page do not reach. */
export function shielded<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement | null,
  tag: K,
  style: Partial<CSSStyleDeclaration>,
  attributes?: Record<string, string>,
): HTMLElementTagNameMap[K] {
  return element(parent, tag, { ...RESET, ...style }, attributes);
}

/** Writing the same text again would make screen readers repeat it. */
export function setText(part: HTMLElement, text: string): void {
  if (part.textContent === text) {
    return;
  }
  const { firstChild } = part;
  // The same node with another text: in Safari a press on a node that is gone when it ends is no click.
  if (firstChild?.nodeType === 3 && !firstChild.nextSibling) {
    firstChild.nodeValue = text;
  } else {
    part.textContent = text;
  }
}

/** What has the focus. In a shadow root the document only knows its host. */
export const focusedIn = (part: Element) => (part.getRootNode() as Document | ShadowRoot).activeElement;

/** Gives a parent these children. The one with the focus keeps it, and one in its place already is not touched. */
export function arrange(parent: HTMLElement, children: readonly HTMLElement[]): void {
  for (const child of [...parent.children]) {
    if (!children.includes(child as HTMLElement)) {
      child.remove();
    }
  }
  const focused = focusedIn(parent);
  // Moving the one with the focus would take it away, or scroll the page to it. The others go around it.
  const kept = children.find((child) => child.parentNode === parent && child.contains(focused));
  children.forEach((child, i) => {
    if (child === kept) {
      while (parent.children[i] !== child) {
        parent.append(parent.children[i]!);
      }
    } else if (parent.children[i] !== child) {
      parent.insertBefore(child, parent.children[i] ?? null);
    }
  });
}

/** The height of a line of text, as set on the root of the chart. */
export const LINE = 22;
