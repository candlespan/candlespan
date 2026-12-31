import { isObject } from '../tell-page.ts';
import { checkInputs, english, type IndicatorDefinition, type InputValues, type Rules } from './define.ts';

export interface Fitted {
  readonly values: InputValues;
  /** Why something of it is not in `values`, by its name, or under '' for a rule between inputs. */
  readonly lost: Readonly<Record<string, string>>;
}

/**
 * Saved inputs for a definition that may have changed since: what fits stays, what does not fit takes the default, and a name
 * that is gone goes. What `read` leaves in it under a name that is gone is not lost: whoever wrote `read` has seen it.
 */
export function fitInputs(definition: IndicatorDefinition & Pick<Rules, 'read'>, saved: unknown): Fitted {
  const own = isObject(saved) ? { ...saved } : {};
  const read: unknown = definition.read ? definition.read(own) : own;
  const given = isObject(read) ? (read as InputValues) : {};
  const first = checkInputs(definition, given, english);
  if ('values' in first) {
    return { values: first.values, lost: {} };
  }
  const { errors } = first;
  const lost = Object.fromEntries(
    Object.entries(errors).filter(([name]) => !name || !definition.read || Object.hasOwn(definition.inputs, name)),
  );
  const fitting = Object.fromEntries(Object.entries(given).filter(([name]) => !Object.hasOwn(errors, name)));
  const second = checkInputs(definition, fitting, english);
  if ('values' in second) {
    return { values: second.values, lost };
  }
  const defaults = Object.fromEntries(Object.entries(definition.inputs).map(([name, input]) => [name, input.default]));
  return { values: Object.freeze(defaults), lost: { ...lost, ...second.errors } };
}
