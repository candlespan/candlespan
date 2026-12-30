/**
 * Where a control stands: in the row above the chart, at the right end of that row, or in an element of the page. Below
 * a narrow chart 'end' is the dock.
 */
export type ControlPlace = 'top' | 'end' | HTMLElement;

/** Not `instanceof`: an element can be of another window, and a server has no elements. */
export const isElement = (value: unknown): value is HTMLElement => (value as Node | null | undefined)?.nodeType === 1;

export const isPlace = (value: unknown): value is ControlPlace =>
  value === 'top' || value === 'end' || isElement(value);

/** Why `place` is none. */
export const noPlace = (place: unknown) =>
  `"place" must be "top", "end" or an element of the page, got ${typeof place === 'string' ? `"${place}"` : typeof place}`;
