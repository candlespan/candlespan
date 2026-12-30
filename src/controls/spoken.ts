import { shielded } from './element.ts';

/** A text that only screen readers get. It has to be in the page before its text is, or nobody announces that. */
export const spokenText = (parent: HTMLElement | null, attributes: Record<string, string>): HTMLElement =>
  shielded(
    parent,
    'div',
    {
      display: 'block',
      position: 'absolute',
      width: '1px',
      height: '1px',
      margin: '-1px',
      overflow: 'hidden',
      clipPath: 'inset(50%)',
      whiteSpace: 'nowrap',
    },
    attributes,
  );
