import { isWaiting } from '../active-list.ts';
import { isObject } from '../../tell-page.ts';
import type { InputValues } from '../define.ts';
import type { SetEntry, SetsHost } from './types.ts';
import { versionOf } from './version.ts';

/** The indicators of a chart as they are now, for a set. Nothing is left out: one that waits is as it is stored. */
export const snapshotOf = ({ list: { entries }, options }: Pick<SetsHost, 'list' | 'options'>): readonly SetEntry[] =>
  entries.map((item): SetEntry => {
    const { id, hidden, inputs, name } = item.entry;
    const stored = (isObject(inputs) ? { ...inputs } : {}) as InputValues;
    // One that waits has perhaps a list that has not told it yet.
    const versionId = versionOf(options().available, id)?.versionId ?? (isWaiting(item) ? '' : undefined);
    const own = { id, ...(hidden && { hidden }), ...(versionId !== undefined && { versionId }) };
    if (isWaiting(item)) {
      return { ...own, ...(name !== undefined && { name }), inputs: stored };
    }
    const values = { ...item.inputs };
    const isWhole = Object.keys(stored).every((input) => stored[input] === values[input]);
    return {
      ...own,
      name: item.indicator.name,
      inputs: values,
      pane: item.indicator.pane,
      ...(!isWhole && { original: stored }),
    };
  });
