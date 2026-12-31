import { isObject } from '../../tell-page.ts';
import type { FromMonaco, Mark, MostMarks } from './messages.ts';

export const MOST_MARKS: MostMarks = 100;
/** Characters. A script that can be saved is far shorter. */
const MOST_TEXT = 5_000_000;
/** Characters: more is no use in the panel. */
const MOST_OF_MARK = 500;

const isPlace = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 1;

function markOf(given: unknown): Mark | null {
  if (!isObject(given)) {
    return null;
  }
  const { line, column, text } = given as Record<string, unknown>;
  if (!isPlace(line) || !(column === null || isPlace(column)) || typeof text !== 'string') {
    return null;
  }
  return { line, column, text: text.slice(0, MOST_OF_MARK) };
}

/** A message of the frame, copied field by field, or null if it is none that we know. */
export function fromMonaco(given: unknown): FromMonaco | null {
  if (!isObject(given)) {
    return null;
  }
  const { type, textId, text, marks, reason } = given as Record<string, unknown>;
  if (type === 'opened') {
    return { type };
  }
  if (type === 'failed') {
    return { type, reason: String(reason).slice(0, MOST_OF_MARK) };
  }
  if (!Number.isSafeInteger(textId)) {
    return null;
  }
  const id = textId as number;
  if (type === 'changed' || type === 'save') {
    return typeof text === 'string' && text.length <= MOST_TEXT ? { type, textId: id, text } : null;
  }
  if (type !== 'checked' || !Array.isArray(marks) || marks.length > MOST_MARKS) {
    return null;
  }
  const known = marks.map(markOf);
  return known.includes(null) ? null : { type, textId: id, marks: known as Mark[] };
}
