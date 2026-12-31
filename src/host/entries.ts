import type { AnyModule, ModuleEntry, TitledEntry } from '../module-types.ts';

export function isModule(value: unknown): value is AnyModule {
  const { name, attach } = (value ?? {}) as Partial<AnyModule>;
  return typeof name === 'string' && typeof attach === 'function';
}

function isTitled(value: unknown): boolean {
  const { title, load } = (value ?? {}) as Partial<TitledEntry<AnyModule>>;
  return typeof title === 'string' && typeof load === 'function';
}

/** Throws for a list that no chart can have. */
export function checkModules(entries: readonly ModuleEntry[]): void {
  if (!Array.isArray(entries)) {
    throw new TypeError('"modules" has to be a list');
  }
  if (!entries.every((entry) => isModule(entry) || typeof entry === 'function' || isTitled(entry))) {
    throw new TypeError('An entry of "modules" has to be a module, a function that loads one, or { title, load }');
  }
  if (new Set(entries).size < entries.length) {
    throw new RangeError('An entry of "modules" is in the list twice');
  }
}

/** None for a module. */
export function loaderOf(entry: ModuleEntry): (() => Promise<AnyModule>) | undefined {
  if (isModule(entry)) {
    return;
  }
  return typeof entry === 'function' ? entry : () => entry.load();
}

/** Of the entry itself: a module says its own one. */
export function titleOf(entry: ModuleEntry): string | undefined {
  return isModule(entry) || typeof entry === 'function' ? undefined : entry.title;
}
