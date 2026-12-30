import { RESET } from './element.ts';

// Drawn in a square of 16, with lines only.
export const SETTINGS = 'M2 5h4m4 0h4M2 11h2m4 0h6M6 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4 11a2 2 0 1 0 4 0 2 2 0 1 0-4 0';
export const CROSS = 'M4 4l8 8M12 4l-8 8';
export const AGAIN = 'M13 8a5 5 0 1 1-1.5-3.54L13 6M13 2.8V6H9.8';
export const STAR = 'M8 2.2L9.62 6.28L13.99 6.55L10.62 9.35L11.7 13.6L8 11.25L4.3 13.6L5.38 9.35L2.01 6.55L6.38 6.28z';
export const PENCIL = 'M10.6 3.2l2.2 2.2L5.6 12.6l-2.9.7.7-2.9zM9.2 4.6l2.2 2.2';
export const BIN = 'M3 4.5h10M6.2 4.5v-1.6h3.6v1.6M4.3 4.5l.6 8.6h6.2l.6-8.6M6.9 7.2v3.4M9.1 7.2v3.4';
export const SHOWN =
  'M1.5 8S4 3.8 8 3.8 14.5 8 14.5 8 12 12.2 8 12.2 1.5 8 1.5 8M6.2 8a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0';
export const DOWN = 'M4.5 6.5 8 10l3.5-3.5';
export const CHECK = 'M3.33 8.33l3 3L12.67 5';

// Drawn in a square of 24.
export const PLUS = 'M12 5v14M5 12h14';
export const LEFT = 'M14.5 6 8.5 12l6 6';
export const RIGHT = 'M9.5 6l6 6-6 6';
export const CLOCK = 'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 7.5V12l3 2';
export const LOCK = 'M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11';
export const DOTS = 'M5 12h.01M12 12h.01M19 12h.01';

/** A picture for the eye only: the button or field that it is in needs a name. `box` is the square that it was drawn in. */
export function icon(
  parent: HTMLElement,
  path: string,
  style: Partial<CSSStyleDeclaration> = {},
  box: 16 | 24 = 16,
): SVGElement {
  const create = <K extends 'svg' | 'path'>(tag: K) => document.createElementNS('http://www.w3.org/2000/svg', tag);
  const svg = create('svg');
  svg.setAttribute('viewBox', `0 0 ${box} ${box}`);
  svg.setAttribute('aria-hidden', 'true');
  // Not as attributes, because a rule of the page wins against them. On both parts, because it can be about either.
  const strokeWidth = String((1.5 * box) / 16); // 1.5 px on the screen
  const lines = { fill: 'none', stroke: 'currentColor', strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round' };
  Object.assign(svg.style, RESET, { display: 'block', flex: 'none', width: '16px', height: '16px' }, lines, style);
  const line = svg.appendChild(create('path'));
  // The shape is a property of CSS too, except in Safari, and the reset would take it.
  Object.assign(line.style, RESET, { display: 'inline', d: `path("${path}")` }, lines, { fill: 'inherit' });
  line.setAttribute('d', path);
  parent.append(svg);
  return svg;
}

export const MAGNIFIER = 'M2.5 7a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0M10.5 10.5 14 14';
