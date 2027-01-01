import { ownValue, sameJson } from '../json.ts';
import { hasId, isKeyed, keyed, textIn, type Keyed } from '../keyed.ts';
import type { SavedChart } from '../module-apis.ts';
import { isObject } from '../tell-page.ts';

type Put = (before: unknown, mine: unknown, theirs: unknown) => unknown;

/** What only one side has changed counts. Missing is a value too: a "Default" on one side takes the other one away. */
const whole: Put = (before, mine, theirs) => (sameJson(before, mine) ? theirs : mine);

/** Name by name through what both sides have. */
const each = (put: Put, before: unknown, mine: object, theirs: object) =>
  Object.fromEntries(
    [...new Set([...Object.keys(mine), ...Object.keys(theirs)])]
      .map((name) => [name, put(ownValue(before, name), ownValue(mine, name), ownValue(theirs, name))])
      .filter(([, value]) => value !== undefined),
  );

const isNamed = (value: unknown): value is object => isObject(value) && !Array.isArray(value);

/** What stands in a field of an entry. Names in it count one by one: the color of a line has nothing to do with its width. */
const field: Put = (before, mine, theirs) =>
  isNamed(mine) && isNamed(theirs) ? each(whole, before, mine, theirs) : whole(before, mine, theirs);

/** Entry by entry. Between a removal and a change the change counts. */
function list(before: readonly Keyed[], mine: readonly Keyed[], theirs: readonly Keyed[]): readonly unknown[] {
  const [old, here, there] = [before, mine, theirs].map(
    (entries) => new Map(entries.map((entry) => [entry.key, entry])),
  ) as [Map<string, Keyed>, Map<string, Keyed>, Map<string, Keyed>];
  const hasMoved = !sameJson(
    [...old.keys()].filter((key) => here.has(key)),
    [...here.keys()].filter((key) => old.has(key)),
  );
  const [keys, others] = hasMoved ? [[...here.keys()], [...there.keys()]] : [[...there.keys()], [...here.keys()]];
  others.forEach((key, i) => {
    if (keys.includes(key)) {
      return;
    }
    // Before the one that it stands before on its own side, so what "Undo" brings back is at its place.
    const next = others
      .slice(i + 1)
      .map((each) => keys.indexOf(each))
      .find((at) => at >= 0);
    keys.splice(next ?? keys.length, 0, key);
  });
  return keys.flatMap((key) => {
    const [was, a, b] = [old.get(key), here.get(key), there.get(key)];
    // The numbers of an indicator, the one that has an `id`, only make sense together: a mix of two sets is none that anybody has chosen.
    if (a && b) {
      return each(hasId(a) ? whole : field, was, a, b);
    }
    // Taken out on the other side, and not changed on this one.
    return was && sameJson(was, a ?? b) ? [] : (a ?? b);
  });
}

/** A list whose entries have an id or a symbol and no keys has those that the chart gives them. Undefined for what is one value. */
function entriesOf(value: unknown): readonly Keyed[] | undefined {
  if (isKeyed(value) || !Array.isArray(value)) {
    return isKeyed(value) ? value : undefined;
  }
  const name = (['id', 'symbol', 'symbolId'] as const).find((each) => value.every((entry) => textIn(entry, each)));
  return name && keyed(value, name);
}

const setting: Put = (before, mine, theirs) => {
  const [here, there] = [entriesOf(mine), entriesOf(theirs)];
  if (!here || !there || sameJson(before, mine) || sameJson(before, theirs)) {
    return whole(before, mine, theirs);
  }
  return list(entriesOf(before) ?? [], here, there);
};

const isLevel = (value: unknown) => value === undefined || isNamed(value);

/** A level of names. One that is something else, such as a number of a newer version, is a value. */
const names =
  (put: Put): Put =>
  (before, mine, theirs) => {
    if (!isLevel(mine) || !isLevel(theirs)) {
      return whole(before, mine, theirs);
    }
    const all = each(put, before, mine ?? {}, theirs ?? {});
    return Object.keys(all).length ? all : undefined;
  };

const homes = names(names(names(setting)));

/**
 * For whoever stores the text himself. `before` is what `mine` and `theirs` began as. What only one of them has changed
 * counts. Of two changes of one value `mine` counts.
 */
export const together = <T extends SavedChart>(before: T, mine: T, theirs: T): T =>
  (homes(before, mine, theirs) ?? {}) as T;

/** One chart of a layout: where it opens is one value, and its settings are put together as above. */
const chartIn: Put = (before, mine, theirs) => {
  if (!isNamed(mine) || !isNamed(theirs)) {
    return whole(before, mine, theirs);
  }
  const settings =
    names(names(setting))(ownValue(before, 'settings'), ownValue(mine, 'settings'), ownValue(theirs, 'settings')) ?? {};
  return { ...each(whole, before, mine, theirs), settings };
};

/** The same for a layout or for what belongs to the person. Null is one that was removed: between that and a change the change counts. */
export function layoutTogether(before: unknown, mine: unknown, theirs: unknown): unknown {
  if (mine === null || theirs === null) {
    return sameJson(before, mine ?? theirs) ? null : (mine ?? theirs);
  }
  if (!isNamed(mine) || !isNamed(theirs)) {
    return whole(before, mine, theirs);
  }
  const part = (name: string, put: Put) => put(ownValue(before, name), ownValue(mine, name), ownValue(theirs, name));
  const [charts, settings] = [part('charts', names(chartIn)), part('settings', names(names(setting)))];
  return {
    ...each(whole, before, mine, theirs),
    ...(ownValue(mine, 'charts') !== undefined && { charts: charts ?? {} }),
    ...(ownValue(mine, 'settings') !== undefined && { settings: settings ?? {} }),
  };
}

/**
 * `before` without the entries of its lists that `sent` has taken out and `now` still has. In `layoutTogether` an entry stays that another
 * one has changed, so there it would look as if the removal had arrived.
 */
export function withoutKept(before: unknown, sent: unknown, now: unknown): unknown {
  const [was, has, there] = [entriesOf(before), entriesOf(sent), entriesOf(now)];
  if (was && has && there) {
    const [left, kept] = [has, there].map((all) => new Set(all.map(({ key }) => key))) as [Set<string>, Set<string>];
    const rest = was.filter(({ key }) => left.has(key) || !kept.has(key));
    return rest.length < was.length ? rest : before;
  }
  return isNamed(before)
    ? Object.fromEntries(
        Object.keys(before).map((name) => [
          name,
          withoutKept(ownValue(before, name), ownValue(sent, name), ownValue(now, name)),
        ]),
      )
    : before;
}
