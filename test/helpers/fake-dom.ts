/** A document without a browser: enough for whole controls to be read and pressed. Nothing has a size, and no style does anything. */
type Values = Record<string, unknown>;
type Listener = (event: never) => void;

export class DomElement {
  readonly nodeType = 1;
  readonly style: Values = { setProperty() {} };
  readonly dataset: Record<string, string> = {};
  /** Of a dialog. */
  open = false;
  readonly tag: string;
  parentNode: DomElement | null = null;
  children: DomElement[] = [];
  title = '';
  value = '';
  tabIndex = -1;
  readonly isConnected = true;
  readonly offsetWidth = 0;
  readonly offsetHeight = 0;
  readonly offsetLeft = 0;
  readonly offsetTop = 0;
  private text = '';
  private readonly attributes = new Map<string, string>();
  private readonly listeners = new Map<string, Listener[]>();
  private readonly page: DomPage;

  constructor(tag: string, page: DomPage) {
    this.tag = tag;
    this.page = page;
  }

  get textContent(): string {
    return this.children.length ? this.children.map((each) => each.textContent).join(' ') : this.text;
  }
  set textContent(text: string) {
    this.replaceChildren();
    this.text = text;
  }

  get firstChild(): DomElement | null {
    return this.firstElementChild;
  }
  get firstElementChild(): DomElement | null {
    return this.children[0] ?? null;
  }
  get lastElementChild(): DomElement | null {
    return this.children.at(-1) ?? null;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  matches(selector: string): boolean {
    return selector
      .split(', ')
      .some(
        (each) =>
          each === this.tag ||
          (each === '[tabindex]' && this.tabIndex >= 0) ||
          (each === '[popover]' && this.attributes.has('popover')),
      );
  }
  contains(other: DomElement | null): boolean {
    for (let each = other; each; each = each.parentNode) {
      if (each === this) {
        return true;
      }
    }
    return false;
  }

  insertBefore(child: DomElement, before: DomElement | null): void {
    child.remove();
    child.parentNode = this;
    this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, child);
  }
  append(...children: DomElement[]): void {
    for (const child of children) {
      this.insertBefore(child, null);
    }
  }
  prepend(...children: DomElement[]): void {
    const [first = null] = this.children;
    for (const child of children) {
      this.insertBefore(child, first);
    }
  }
  appendChild(child: DomElement): DomElement {
    this.append(child);
    return child;
  }
  replaceChildren(...children: DomElement[]): void {
    for (const child of [...this.children]) {
      child.remove();
    }
    this.append(...children);
  }
  remove(): void {
    const { parentNode, page } = this;
    if (!parentNode) {
      return;
    }
    parentNode.children = parentNode.children.filter((each) => each !== this);
    this.parentNode = null;
    if (this.contains(page.activeElement)) {
      page.activeElement = null;
    }
  }

  getRootNode() {
    return this.page;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  getClientRects() {
    return [0];
  }
  scrollIntoView(): void {}
  animate(): void {}
  showModal(): void {
    this.open = true;
  }
  close(): void {
    this.open = false;
  }
  select(): void {}
  focus(): void {
    this.page.activeElement = this;
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  removeEventListener(type: string, listener: Listener): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((each) => each !== listener),
    );
  }
  /** From the inside out, whatever the event says of that. */
  dispatchEvent(event: { readonly type: string; readonly isStopped?: boolean; readonly isEnded?: boolean }): void {
    for (let each: DomElement | null = this; each && !event.isStopped; each = each.parentNode) {
      if (!(event instanceof Event)) {
        Object.assign(event, { currentTarget: each });
      }
      for (const listener of each.listeners.get(event.type) ?? []) {
        if (!event.isEnded) {
          listener(event as never);
        }
      }
      if (event instanceof Event) {
        return;
      }
    }
  }

  /** As the browser does it after something that a person has done. Returns whether it goes on, such as from a key to a click. */
  fire(type: string, values: Values = {}): boolean {
    const event = {
      type,
      target: this,
      defaultPrevented: false,
      isStopped: false,
      isEnded: false,
      detail: 0,
      clientX: 0,
      clientY: 0,
      timeStamp: this.page.now(),
      ...values,
      preventDefault: () => void (event.defaultPrevented = true),
      stopPropagation: () => void (event.isStopped = true),
      stopImmediatePropagation: () => void (event.isStopped = event.isEnded = true),
    };
    this.dispatchEvent(event);
    return !event.defaultPrevented;
  }

  /** All that have this tag, from the first one down. */
  all(tag: string): DomElement[] {
    return this.children.flatMap((each) => [...(each.tag === tag ? [each] : []), ...each.all(tag)]);
  }
  /** Whether a style hides it or what it is in. */
  get isHidden(): boolean {
    return this.style.display === 'none' || this.style.visibility === 'hidden' || (this.parentNode?.isHidden ?? false);
  }
}

export class DomPage {
  activeElement: DomElement | null = null;
  private time = 1e6;
  /** Long after the last event: what a second click must not do is no matter here. */
  now = (): number => (this.time += 10_000);
  createElement = (tag: string) => new DomElement(tag, this);
  createElementNS = (_: string, tag: string) => new DomElement(tag, this);
}

/** Everything of a window that the controls ask for. */
export const domGlobals = () => ({
  document: new DomPage(),
  devicePixelRatio: 1,
  matchMedia: () => ({ matches: false }),
  addEventListener() {},
  requestAnimationFrame: () => 0,
  cancelAnimationFrame() {},
});
