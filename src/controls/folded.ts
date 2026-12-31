import type { MenuOpener } from './menu-button.ts';

/** How a button stands in the list "More" while there is no room for it. */
export interface Folded {
  look(): {
    readonly label: string;
    readonly icon?: string | undefined; // path data in a square of 24
    readonly note?: string | undefined;
    readonly off?: string | undefined; // as in MenuItem
    readonly pressed?: boolean | undefined; // of a switch
  };
  /** What a press there does. A list or a dialog opens at the opener. */
  press(opener: MenuOpener): void;
  /** Closes the list or the dialog, if one is open. */
  close?(): void;
  /** What stands beside the button, such as an open form, stays. */
  hide(isHidden: boolean): void;
}

// Not in the core: what is in it knows nothing of the others, and only `more` asks.
const all = /* @__PURE__ */ new WeakMap<Element, Folded>();

/** Lets `more` take the button away. One that says nothing always stays, and so does one with null. */
export function foldable(element: HTMLElement, folded: Folded | null): void {
  if (folded) {
    all.set(element, folded);
  } else {
    all.delete(element);
  }
}

/** Of an element of a module, or of a button in it. */
export const foldedIn = (element: Element): Folded | undefined =>
  all.get(element) ?? [...element.querySelectorAll('*')].map((each) => all.get(each)).find(Boolean);
