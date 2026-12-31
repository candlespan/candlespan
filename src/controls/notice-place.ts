import { shielded } from './element.ts';
import { icon } from './icons.ts';

const ALERT = 'M12 3.75l9.75 16.5H2.25zM12 9.75v4.5M12 17.25v.015';

export interface Notice {
  readonly level: 'block' | 'warn' | 'info';
  readonly text: string;
}

/** Gives a parent these children, and touches only what is another one: a button may have the focus or be pressed. */
export function fill(parent: HTMLElement, children: readonly HTMLElement[]): void {
  for (const child of [...parent.children]) {
    if (!children.includes(child as HTMLElement)) {
      child.remove();
    }
  }
  children.forEach((child, i) => {
    if (parent.children[i] !== child) {
      parent.insertBefore(child, parent.children[i] ?? null);
    }
  });
  parent.style.display = children.length ? 'flex' : 'none';
}

/** A place for one icon that is drawn again only when it is another one. */
export function iconPlace(parent: HTMLElement): (path: string | null, color: string) => void {
  const place = shielded(parent, 'span', { flex: 'none' });
  let drawn = '';
  return (path, color) => {
    const next = `${path} ${color}`;
    if (next === drawn) {
      return;
    }
    drawn = next;
    place.replaceChildren();
    place.style.display = path === null ? 'none' : 'block';
    if (path !== null) {
      icon(place, path, { color }, 24);
    }
  };
}

/** A place for what somebody has to know of a line. It is written again only when it is something else. */
export function noticePlace(
  parent: HTMLElement,
  style: Partial<CSSStyleDeclaration>,
): (notices: readonly Notice[], warning: string) => void {
  const place = shielded(parent, 'div', style);
  let written: string | undefined;
  return (notices, warning) => {
    const next = [warning, ...notices.map(({ level, text }) => `${level} ${text}`)].join('\n');
    if (next === written) {
      return;
    }
    written = next;
    fill(
      place,
      notices.map(({ level, text }) => {
        const color =
          level === 'block'
            ? 'var(--candlespan-destructive)'
            : level === 'info'
              ? 'var(--candlespan-muted-foreground)'
              : 'inherit';
        const row = shielded(null, 'div', { display: 'flex', gap: '4px', color });
        if (level !== 'info') {
          icon(row, ALERT, level === 'warn' ? { color: warning } : {}, 24);
        }
        shielded(row, 'span', { display: 'block', minWidth: '0', overflowWrap: 'anywhere' }).textContent = text;
        return row;
      }),
    );
  };
}
