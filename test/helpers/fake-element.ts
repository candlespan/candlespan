/** Enough of an element for a control without a browser. */
export class FakeElement extends EventTarget {
  readonly style = {};
  readonly attributes: Record<string, string> = {};
  title = '';
  readonly nodeType = 1;
  readonly offsetHeight = 0;
  textContent = '';
  readonly children: FakeElement[] = [];
  private readonly tag: string;

  constructor(tag: string) {
    super();
    this.tag = tag;
  }

  matches(tag: string): boolean {
    return tag === this.tag;
  }

  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }

  /** Of a canvas: a character is 7 px wide. */
  getContext() {
    return { font: '', measureText: (text: string) => ({ width: 7 * text.length }) };
  }

  append(...children: FakeElement[]): void {
    this.children.push(...children);
  }
  replaceChildren(): void {}
}

export const fakeDocument = { createElement: (tag: string) => new FakeElement(tag) };
