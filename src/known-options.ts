import { isObject } from './tell-page.ts';

/**
 * `current` with `changes`: what is missing stays, and `undefined` is the default, which the caller knows. Throws for a name that is
 * not in `names`, because a typo that does nothing is hard to find. Reads each once, also what an instance has from its class.
 */
export function withChanges<Options extends object>(
  owner: string,
  names: readonly (keyof Options & string)[],
  current: Partial<Options>,
  changes: Partial<Options>,
): Partial<Options> {
  if (!isObject(changes)) {
    throw new TypeError(`${owner}: options must be an object`);
  }
  const unknown = Object.keys(changes).find((name) => !names.some((each) => each === name));
  if (unknown !== undefined) {
    throw new TypeError(`${owner}: unknown option "${unknown}"`);
  }
  return Object.fromEntries(
    names.map((name) => [name, (name in changes ? changes : current)[name]]),
  ) as Partial<Options>;
}
