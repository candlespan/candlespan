import { FONT } from '../controls/button.ts';
import { setText, shielded } from '../controls/element.ts';
import { LEFT, outlined } from '../controls/legend-view.ts';
import { spokenText } from '../controls/spoken.ts';
import type { ModuleChart } from '../module-types.ts';
import type { MarketState } from './types.ts';
import { stateName, type Words } from './words.ts';

export interface Line {
  /** `text`: null as long as there is nothing to tell. `about`: the symbol, whose first "open" is no news. */
  show(text: string | null, state: MarketState | null, about: string | null, words: Words): void;
}

/** The text under the legend while the market is not certainly open, and what a screen reader hears when that changes. */
export function addLine({ main, addElement }: Pick<ModuleChart, 'main' | 'addElement'>): Line {
  // A press goes through it to the chart.
  const root = shielded(null, 'div', { display: 'block', pointerEvents: 'none' }, { 'data-part': 'market-line' });
  const line = shielded(root, 'div', {
    display: 'none',
    ...FONT,
    fontSize: '12px',
    lineHeight: '18px',
    overflowWrap: 'anywhere',
  });
  const spoken = spokenText(null, { 'aria-live': 'polite', 'data-part': 'market-spoken' });
  // Not in the plot: while something is drawn there nothing in it is read, and a halt has to be.
  addElement('over', spoken);
  let last = { about: null as string | null, is: '' };
  main.addElement(root, ({ width, height, legendHeight, theme }) => {
    root.style.width = `${Math.max(0, width - 2 * LEFT)}px`;
    line.style.textShadow = outlined(theme.background);
    // In a chart that is too low for it it lies over the legend: without it the market would seem to be open.
    return { x: LEFT, y: Math.max(0, Math.min(legendHeight, height - line.offsetHeight)) };
  });
  return {
    show(text, state, about, words) {
      setText(line, text ?? '');
      line.style.display = text ? 'block' : 'none';
      // Another wording is not spoken, such as the next opening after midnight.
      const is = state ? `${state.is} ${state.reason} ${state.certain || state.is !== 'open'}` : text ? 'doubt' : '';
      const isFirst = last.about !== about || !last.is;
      if (!isFirst && is === last.is) {
        return;
      }
      last = { about, is };
      if (text) {
        setText(spoken, text);
      } else if (!isFirst && state) {
        setText(spoken, stateName(state, words));
      } else {
        setText(spoken, '');
      }
    },
  };
}
