import { PRICES } from '../../controls/inputs.ts';
import { writeNumber } from '../../controls/write-number.ts';
import { ownValue } from '../../json.ts';
import type { ModuleChart } from '../../module-types.ts';
import { isWaiting, type ActiveItem } from '../active-list.ts';
import { titleOf } from '../indicator-layer.ts';
import type { KeyedIndicator } from '../stored-list.ts';
import { noteOf } from '../waiting-layer.ts';
import type { SavedSet, SetEntry, SetsHost } from './types.ts';
import { versionOf } from './version.ts';

/** What becomes of one indicator of a set on this chart. */
export interface PlannedRow {
  /** 'RSI 14', with the inputs that it would have. */
  readonly title: string;
  readonly hidden: boolean;
  /** What is not as it was saved. Empty: nothing. */
  readonly changes: readonly string[];
  /** Null: it cannot be used now, and `changes` says why. */
  readonly next: KeyedIndicator | null;
  /** Its list has not arrived. */
  readonly reload?: (() => void) | undefined;
}

export interface Words {
  readonly text: ModuleChart['text'];
  readonly locale: string | undefined;
}

/** As a form shows it. `item` is undefined for an input that is gone. */
function written(value: unknown, item: ActiveItem | undefined, name: string, { text, locale }: Words): string {
  const word = String(value);
  const input = item && Object.hasOwn(item.indicator.inputs, name) ? item.indicator.inputs[name] : undefined;
  return typeof value === 'number'
    ? writeNumber(value, locale)
    : typeof value === 'boolean'
      ? value
        ? text('on')
        : text('off')
      : input?.type === 'choice'
        ? text(String(ownValue(input.labels, word) ?? word))
        : input?.type === 'source'
          ? text(String(ownValue(PRICES, word) ?? word))
          : word;
}

/** Everything that differs from what was saved. An input that the set does not name follows its default. */
function changesOf({ inputs = {}, pane }: SetEntry, item: ActiveItem, words: Words): string[] {
  const { text } = words;
  const { indicator } = item;
  const changes = Object.entries(inputs).flatMap(([name, saved]) => {
    if (!Object.hasOwn(indicator.inputs, name)) {
      return [text('{input} {value} is gone', { input: name, value: written(saved, undefined, name, words) })];
    }
    const now = item.inputs[name];
    if (now === saved) {
      return [];
    }
    return [
      text('{input} {before} → {now}', {
        input: text(indicator.inputs[name]!.label),
        before: written(saved, item, name, words),
        now: written(now, item, name, words),
      }),
    ];
  });
  if (pane && pane !== indicator.pane) {
    changes.push(indicator.pane === 'main' ? text('is drawn over the prices now') : text('has a pane of its own now'));
  }
  return changes;
}

/** The same inputs say nothing about what an indicator of a list calculates. */
function versionChange({ versionId }: SetEntry, now: ReturnType<typeof versionOf>, text: Words['text']): string[] {
  if (versionId === undefined || versionId === (now?.versionId ?? '')) {
    return [];
  }
  if (!now || !versionId) {
    return [text('nobody can tell whether the indicator has changed')];
  }
  return [
    now.lastWorking
      ? text('the indicator has changed, and its last working version runs')
      : text('the indicator has changed'),
  ];
}

/** What `set` would be on this chart now, by the definitions and the locks of now. Changes nothing. Runs `read` and `validate` of the page. */
export const planOf = (
  set: SavedSet,
  { list, catalog, options, chart: { text } }: SetsHost,
  locale: string | undefined,
): readonly PlannedRow[] =>
  set.active.map((entry): PlannedRow => {
    const { id, name, inputs, hidden = false } = entry;
    const item = list.preview({ id, key: '', ...(name !== undefined && { name }), ...(inputs && { inputs }) });
    if (isWaiting(item)) {
      const title = item.name === null ? id : text(item.name);
      return {
        title,
        hidden,
        changes: [noteOf(item, text).text],
        next: null,
        ...(item.why === 'not loaded' && { reload: () => catalog.reload(id) }),
      };
    }
    const next = { ...list.entryOf(id, item.inputs), ...(hidden && { hidden }) };
    const changes = [
      ...changesOf(entry, item, { text, locale }),
      ...versionChange(entry, versionOf(options().available, id), text),
    ];
    return { title: titleOf(item, text, locale), hidden, changes, next };
  });
