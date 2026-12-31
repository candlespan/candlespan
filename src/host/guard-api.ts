type Run = (...args: unknown[]) => unknown;

const refuse = () => false;

/** Traps for an object that the page may read only. Trying to change it is a TypeError. */
export const readOnly = {
  defineProperty: refuse,
  deleteProperty: refuse,
  preventExtensions: refuse,
  setPrototypeOf: refuse,
};

/** Asked of every object: by `await`, by `JSON.stringify` and, with a line in front, by a framework. */
const USUAL = /^(then$|toJSON$|_)/;

/**
 * What `ready()` gives. Its type names each module that the chart can have. One that a condition or a later list has left out
 * cannot be seen there, so to read it is an error that says so.
 */
export const readyApis = (apis: Record<string, unknown>) =>
  new Proxy(apis, {
    get(_, name) {
      if (name in apis || typeof name === 'symbol' || USUAL.test(name)) {
        return Reflect.get(apis, name) as unknown;
      }
      const what = 'the chart has no module of this name with an API. For one that can be missing read';
      throw new TypeError(`ready() has no "${name}": ${what} \`chart.modules.${name}\``);
    },
  });

/**
 * An API as the page gets it. It shows what the API has, but once the module has left, functions and setters do
 * nothing. Getters still run, so that what could be read stays readable. What throws before that reaches the caller.
 * Functions work without `this`, so the page can take them apart.
 * shortcut: other objects that an API holds or returns are not guarded, do it when a module gives out one with functions.
 */
export function guardApi(api: unknown, hasLeft: () => boolean): unknown {
  if ((typeof api !== 'object' && typeof api !== 'function') || api === null) {
    return api;
  }
  const apply = (run: Run, _this: unknown, args: unknown[]) => {
    if (hasLeft()) {
      return;
    }
    const result = Reflect.apply(run, api, args);
    return result === api ? shown : result;
  };
  // The same one for every read, so that the page can compare them.
  const guarded = new WeakMap<Run, Run>();
  const read = (key: PropertyKey): unknown => {
    const value: unknown = Reflect.get(api, key);
    if (value === api) {
      return shown;
    }
    if (typeof value !== 'function') {
      return value;
    }
    const run = value as Run;
    if (!guarded.has(run)) {
      guarded.set(run, new Proxy(run, { apply }));
    }
    return guarded.get(run);
  };
  // Not a proxy of the API itself: that one could not give other functions than a frozen API has.
  const standIn = typeof api === 'function' ? () => {} : {};
  const shown: object = new Proxy(standIn, {
    ...readOnly,
    apply: (_, self, args) => apply(api as Run, self, args),
    get: (_, key) => read(key),
    set: (_, key, value) => hasLeft() || Reflect.set(api, key, value),
    has: (_, key) => key in api,
    ownKeys: () => Reflect.ownKeys(api),
    getPrototypeOf: () => Reflect.getPrototypeOf(api),
    getOwnPropertyDescriptor(_, key) {
      const own = Reflect.getOwnPropertyDescriptor(api, key);
      if (!own) {
        return undefined;
      }
      const content = own.get ? { get: () => read(key) } : { value: read(key) };
      return { ...content, enumerable: own.enumerable, configurable: true };
    },
  });
  return shown;
}
