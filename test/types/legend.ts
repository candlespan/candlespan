// Rows in the legend as a module gives them. Checked by `npm run check` and never run.
import type { LegendRow } from '../../src/index.ts';

export const rows: LegendRow[] = [
  {
    label: 'Flow',
    values: [{ text: '5', color: '#fff', late: true }],
    note: { text: 'no answer', kind: 'error' },
    actions: [{ icon: 'again', label: 'Try again', run: (button) => button.focus() }],
  },
  // @ts-expect-error a note is quiet or an error
  { label: 'Flow', values: [], note: { text: 'no answer', kind: 'loud' } },
  // @ts-expect-error there is no such icon
  { label: 'Flow', values: [], actions: [{ icon: 'help', label: 'Help', run() {} }] },
];
