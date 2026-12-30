type Next = (from: number, to: number) => number;

const some = <T>(next: Next, from: number, to: number, make: (at: number) => T) =>
  Array.from({ length: next(from, to) }, (_, at) => make(at));
const oneOf = <T>(next: Next, all: readonly T[]) => all[next(0, all.length - 1)]!;
/** Few names and few values, so that two texts meet often. */
const named = (next: Next, names: readonly string[], make: () => unknown) =>
  Object.fromEntries(some(next, 1, 2, () => [oneOf(next, names), make()]));

const entry = (next: Next, key: string) => ({
  key,
  id: 'macd',
  inputs: { fast: next(1, 3), slow: next(1, 3) },
  ...(next(0, 2) ? {} : { hidden: next(0, 1) === 1 }),
  ...(next(0, 3) ? {} : { later: [next(1, 2)] }),
});

function list(next: Next) {
  const keys = ['a', 'b', 'c', 'd', 'e'].map((key) => ({ key, at: next(0, 99) })).filter(({ at }) => at > 30);
  return keys.sort((a, b) => a.at - b.at).map(({ key }) => entry(next, key));
}

const value = (next: Next) =>
  oneOf(next, [() => next(1, 3), () => 'up', () => [next(1, 2)], () => ({ grid: next(0, 1) }), () => null])();
const settings = (next: Next) => named(next, ['height', 'color', '__proto__'], () => value(next));
const modules = (next: Next) => ({
  ...named(next, ['volume', 'constructor', 'acme'], () => settings(next)),
  ...(next(0, 3) ? { indicators: { active: list(next) } } : {}),
});

/** A text with known and unknown parts: modules, settings, lists with keys, entries with fields that nobody knows. No part of it is empty. */
export function randomText(next: Next): { layout?: object; person?: object } {
  return {
    ...(next(0, 5) ? { layout: modules(next) } : {}),
    ...(next(0, 2) ? {} : { person: modules(next) }),
    ...(next(0, 5) ? {} : { later: next(1, 2) }),
  };
}

/** Anything that JSON can say, also in the wrong place: texts for objects, null, lists, `__proto__`, numbers like 1e308. */
export function randomJunk(next: Next, depth = 4): unknown {
  const deeper = () => randomJunk(next, depth - 1);
  const names = ['layout', 'person', 'indicators', 'active', 'key', 'inputs', '__proto__', 'constructor', ''];
  return oneOf(next, [
    () => oneOf(next, [null, true, 0, -0.5, 1e308, '', '{"ver', 'a']),
    () => (depth ? some(next, 0, 3, deeper) : []),
    () => (depth ? Object.fromEntries(some(next, 0, 3, () => [oneOf(next, names), deeper()])) : {}),
  ])();
}
