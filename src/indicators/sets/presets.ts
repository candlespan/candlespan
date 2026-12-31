import { plain } from '../../json.ts';
import { hasId, textIn } from '../../keyed.ts';
import { isObject } from '../../tell-page.ts';
import type { PresetSet, SetItem } from './types.ts';

/** Before the id of a set of the page, so that none of a trader is the same. */
const OF_PAGE = 'page:';

const FIELDS: readonly string[] = ['id', 'inputs', 'hidden', 'name'];

/** Copied and frozen. Throws for what cannot be a set, because the page can repair that. */
export function presetsOf(sets: readonly PresetSet[]): readonly SetItem[] {
  if (!Array.isArray(sets)) {
    throw new TypeError('indicatorSets: "available" must be a list of sets');
  }
  const ids = new Set<string>();
  return Object.freeze(
    sets.map((set: unknown): SetItem => {
      const [id, name] = [textIn(set, 'id'), textIn(set, 'name').trim()];
      if (!id || !name) {
        throw new TypeError('indicatorSets: each set needs an "id" and a "name"');
      }
      if (ids.has(id)) {
        throw new RangeError(`indicatorSets: the set "${id}" is there twice`);
      }
      ids.add(id);
      const { active } = plain(set) as { active?: unknown };
      if (!Array.isArray(active) || !active.length) {
        throw new TypeError(`indicatorSets: the set "${id}" needs a list "active" with an indicator`);
      }
      for (const entry of active) {
        if (!hasId(entry)) {
          throw new TypeError(`indicatorSets: an indicator of the set "${id}" has no id`);
        }
        const { inputs = {} } = entry as { inputs?: unknown };
        const unknown = Object.keys(entry).find((field) => !FIELDS.includes(field));
        if (unknown !== undefined) {
          throw new TypeError(`indicatorSets: "${entry.id}" of the set "${id}" has the unknown field "${unknown}"`);
        }
        if (!isObject(inputs)) {
          throw new TypeError(`indicatorSets: the inputs of "${entry.id}" of the set "${id}" must be an object`);
        }
      }
      return Object.freeze({ id: OF_PAGE + id, name, active, fixed: true });
    }),
  );
}
