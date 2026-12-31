import { expect, test, vi } from 'vitest';
import { readSaved } from '../../../src/chart/saved-text.ts';
import { KeptSettings, type Saved } from '../../../src/host/kept-settings.ts';

type Item = { key: string; kind?: string };

/** Fresh, because `read` counts its calls. */
function tableOf(kinds: readonly string[] = ['known']) {
  const read = vi.fn((value: unknown) => {
    if (!Array.isArray(value)) {
      throw new Error('needs a list');
    }
    return value.filter((item: Item) => kinds.includes(item.kind!)) as Item[];
  });
  return {
    size: { type: 'number', label: 'Size', default: 1, min: 0, max: 10 },
    width: { type: 'integer', label: 'Width', default: 2, min: 1, max: 9, home: 'person' },
    list: { default: [] as Item[], read },
  } as const;
}

function setup(saved?: Saved, table = tableOf()) {
  const reports: string[] = [];
  const kept = new KeptSettings(readSaved(saved, () => {}));
  const settings = kept.open('a', table, (error) => reports.push(error.message));
  let calls = -1; // the first one is at once
  settings.store.watch(() => calls++, true);
  return {
    kept,
    settings,
    reports,
    read: table.list.read,
    now: () => settings.store.current.now,
    from: () => settings.store.current.from,
    calls: () => calls,
  };
}
const known = (...keys: string[]) => keys.map((key) => ({ key, kind: 'known' }));

test('nothing set: now is the default, from says page, saved is {}', () => {
  const { kept, now, from, reports } = setup();
  expect(now()).toEqual({ size: 1, width: 2, list: [] });
  expect(from()).toEqual({ size: 'page', width: 'page', list: 'page' });
  expect(kept.saved).toEqual({});
  expect(reports).toEqual([]);
});

test('a new value goes to the home of its table, and stays where it counts', () => {
  const { kept, settings, now, from } = setup();
  settings.set({ size: 5, width: 3 });
  expect(kept.saved).toEqual({ layout: { a: { size: 5 } }, person: { a: { width: 3 } } });
  expect(from()).toEqual({ size: 'layout', width: 'person', list: 'page' });
  settings.set({ width: 4 }, 'layout');
  settings.set({ width: 5 });
  expect(kept.saved).toEqual({ layout: { a: { size: 5, width: 5 } }, person: { a: { width: 3 } } });
  expect(now().width).toBe(5);
});

test('Default goes one home down each time', () => {
  const { kept, settings, now, from } = setup({ layout: { a: { width: 5 } }, person: { a: { width: 3 } } });
  settings.set({ width: undefined });
  expect([now().width, from().width]).toEqual([3, 'person']);
  settings.set({ width: undefined });
  expect([now().width, from().width, kept.saved]).toEqual([2, 'page', {}]);
  const { saved } = kept;
  settings.set({ width: undefined });
  expect(kept.saved).toBe(saved);
});

test('undefined with a home takes it only from there', () => {
  const { settings, now, from } = setup({ layout: { a: { width: 5 } }, person: { a: { width: 3 } } });
  settings.set({ width: undefined }, 'person');
  expect([now().width, from().width]).toEqual([5, 'layout']);
  settings.set({ width: undefined }, 'person');
  settings.set({ width: undefined }, 'layout');
  expect([now().width, from().width]).toEqual([2, 'page']);
});

test('the page: below the trader, back after Default, never stored', () => {
  const { kept, settings, now } = setup();
  settings.set({ size: 5 });
  settings.setDefaults({ size: 7, list: known('p') });
  expect(now()).toMatchObject({ size: 5, list: known('p') });
  expect(kept.saved).toEqual({ layout: { a: { size: 5 } } });
  settings.set({ size: undefined });
  expect(now().size).toBe(7);
  settings.setDefaults({ size: undefined });
  expect(now().size).toBe(1);
});

test('a value that equals the default is a choice', () => {
  const { kept, settings, now, from, calls } = setup();
  settings.set({ size: 1 });
  expect([kept.saved, from().size, calls()]).toEqual([{ layout: { a: { size: 1 } } }, 'layout', 1]);
  settings.setDefaults({ size: 7 });
  expect(now().size).toBe(1);
});

test('the same content changes nothing', () => {
  const { kept, settings, read, calls } = setup();
  settings.set({ size: 5, list: [{ key: 'x', kind: 'known' }] });
  const [{ saved }, { current }, asked] = [kept, settings.store, read.mock.calls.length];
  settings.set({ size: 5, list: [{ kind: 'known', key: 'x' }] });
  settings.setDefaults({ list: [] });
  expect(kept.saved).toBe(saved);
  expect(settings.store.current).toBe(current);
  expect([calls(), read.mock.calls.length]).toEqual([1, asked]);
  settings.set({ size: 6 });
  expect(settings.store.current.now.list).toBe(current.now.list);
  expect(read.mock.calls.length).toBe(asked);
});

test('a change below the home that counts is stored and tells nobody', () => {
  const { kept, settings, calls } = setup({ layout: { a: { size: 5 } } });
  settings.set({ size: 3 }, 'person');
  expect(kept.saved).toEqual({ layout: { a: { size: 5 } }, person: { a: { size: 3 } } });
  expect(calls()).toBe(0);
});

test('several changes are one call', () => {
  const { settings, calls } = setup();
  settings.set({ size: 5, width: 3, list: known('x') });
  expect(calls()).toBe(1);
});

test('one wrong value, and none is taken', () => {
  const { kept, settings, calls } = setup();
  const { current } = settings.store;
  for (const method of ['set', 'setDefaults'] as const) {
    expect(() => settings[method]({ size: 5, width: 99 })).toThrow(
      new RangeError('a: "width" cannot be 99: At most 9'),
    );
    expect(() => settings[method]({ size: 5, colour: 1 })).toThrow(new TypeError('a: unknown setting "colour"'));
    expect(() => settings[method](null as never)).toThrow(TypeError);
    expect(() => settings[method]({ size: 5, list: 'x' })).toThrow('a: "list" cannot be used: needs a list');
  }
  expect(() => settings.set({ size: 5 }, 'user' as never)).toThrow(
    new TypeError('a: the home has to be "layout" or "person", got "user"'),
  );
  expect([kept.saved, settings.store.current, calls()]).toEqual([{}, current, 0]);
});

test('read: what it returns is seen, what was given is stored, and nothing or what JSON changes does not fit', () => {
  const read = vi.fn((value: unknown) => {
    if (value === 'nothing') {
      return undefined;
    }
    if (Array.isArray(value) && value.some((each) => typeof each !== 'number')) {
      throw new Error('needs numbers');
    }
    return { seen: value };
  });
  const kept = new KeptSettings();
  const settings = kept.open('a', { list: { default: [1], read } }, () => {});
  expect(settings.store.current.now).toEqual({ list: { seen: [1] } });
  settings.set({ list: [2] });
  expect(kept.saved).toEqual({ layout: { a: { list: [2] } } });
  expect(settings.store.current.now).toEqual({ list: { seen: [2] } });
  expect(() => settings.set({ list: 'nothing' })).toThrow('a: "list" cannot be used: read returned nothing');
  expect(() => settings.set({ list: [Number.NaN] })).toThrow('a: "list" cannot be used: needs numbers');
  expect(() => settings.set({ list: () => 1 })).toThrow('a: "list" cannot be used: JSON has no such value');
  expect(kept.saved).toEqual({ layout: { a: { list: [2] } } });
});

test('a stored list loses no entry of a newer version', () => {
  const [a, b, c] = known('a', 'b', 'c');
  const x = { key: 'x', kind: 'newer' };
  const { kept, settings, now } = setup({ layout: { a: { list: [a!, x, b!] } } });
  expect(now().list).toEqual([a, b]);
  settings.set({ list: [a, b, c] });
  settings.set({ list: [b, a, c] });
  settings.set({ list: [a, c] });
  expect(now().list).toEqual([a, c]);
  const again = setup(JSON.parse(JSON.stringify(kept.saved)), tableOf(['known', 'newer']));
  expect(again.now().list).toEqual([a, x, c]);
});

test('a list that did not fit is replaced as a whole', () => {
  const { kept, settings, reports } = setup({ layout: { a: { list: 'old' } } });
  expect(reports).toEqual(['The stored "list" is not used: needs a list']);
  settings.set({ list: known('x') });
  expect(kept.saved).toEqual({ layout: { a: { list: known('x') } } });
  expect(reports).toHaveLength(1);
});

test('without a table: now is {}, any name throws, and it takes no name', () => {
  const kept = new KeptSettings();
  for (const table of [undefined, {}, undefined]) {
    const settings = kept.open('a', table, () => {});
    expect(settings.store.current).toEqual({ now: {}, from: {}, fixed: [], opened: 0 });
    expect(() => settings.set({ size: 5 })).toThrow('a: unknown setting "size"');
  }
});

test('what was given can change later', () => {
  const saved = { layout: { a: { size: 5 } } };
  const table = {
    size: { type: 'number', label: 'Size', default: 1, max: 10 },
    kind: { type: 'choice', label: 'Kind', options: ['x'], default: 'x' },
  };
  const list = known('x');
  const { kept, settings } = setup(saved);
  const other = kept.open('b', table, () => {});
  settings.set({ list });
  saved.layout.a.size = 7;
  table.size.max = 0;
  table.kind.options.push('y');
  list[0]!.kind = 'gone';
  other.set({ size: 9 });
  expect(() => other.set({ kind: 'y' })).toThrow('Not one of x');
  expect(kept.saved).toEqual({ layout: { a: { size: 5, list: known('x') }, b: { size: 9 } } });
  expect(Object.isFrozen(kept.saved.layout!.a!.list)).toBe(true);
});

test('two tables under one name', () => {
  const kept = new KeptSettings();
  const table = { size: { type: 'number', label: 'Size', default: 1 } };
  const open = () => kept.open('a', table, () => {});
  const first = open();
  expect(open).toThrow('another module with this name has settings too');
  first.set({ size: 2 });
  kept.close(first);
  const third = open();
  kept.close(first);
  expect(open).toThrow('another module');
  expect(third.store.current.now).toEqual({ size: 2 });
});

test('a read that opens the same name again: the second one gets it', () => {
  const kept = new KeptSettings();
  let isInside = false;
  const read = (value: unknown) => {
    if (!isInside) {
      isInside = true;
      kept.open('a', { list: { default: 1, read: () => 1 } }, () => {});
    }
    return value;
  };
  expect(() => kept.open('a', { list: { default: 1, read } }, () => {})).toThrow('another module');
});

test('a listener that calls set: all end on the last value', () => {
  const { kept, settings } = setup();
  const heard: unknown[][] = [[], []];
  settings.store.watch(({ now }) => {
    heard[0]!.push(now.size);
    if ((now.size as number) < 3) {
      settings.set({ size: 3 });
    }
  });
  settings.store.watch(({ now }) => heard[1]!.push(now.size));
  settings.set({ size: 2 });
  expect(settings.store.current.now.size).toBe(3);
  expect(heard.map((each) => each.at(-1))).toEqual([3, 3]);
  expect(kept.saved).toEqual({ layout: { a: { size: 3 } } });
});

test('two listeners that never agree', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { kept, settings } = setup();
  for (const size of [3, 4]) {
    settings.store.watch(({ now }) => now.size === size || settings.set({ size }));
  }
  settings.set({ size: 5 });
  expect(error).toHaveBeenCalledTimes(1);
  expect(kept.saved).toEqual({ layout: { a: { size: settings.store.current.now.size } } });
  error.mockRestore();
});

test('after close: set and setDefaults do nothing, now can be read', () => {
  const { kept, settings, now } = setup();
  settings.set({ size: 5 });
  kept.close(settings);
  settings.set({ size: 6 });
  settings.setDefaults({ width: 7 });
  expect(now()).toEqual({ size: 5, width: 2, list: [] });
  expect(kept.saved).toEqual({ layout: { a: { size: 5 } } });
});

/** Two modules, `a` and `b`, and what is heard outside of them. */
function heard(saved?: Saved) {
  const log: unknown[] = [];
  const kept: KeptSettings = new KeptSettings(
    readSaved(saved, () => {}),
    {
      changing: (home, module, counted) => log.push(['changing', home, module, counted, kept.saved]),
      changed: () => log.push(['changed', kept.saved]),
    },
  );
  const [a, b] = ['a', 'b'].map((name) => {
    const settings = kept.open(name, tableOf(), () => {});
    settings.store.watch(({ now }) => log.push([name, now.size]));
    return settings;
  }) as [ReturnType<KeptSettings['open']>, ReturnType<KeptSettings['open']>];
  return { kept, a, b, log };
}

test('changing comes before the listeners with what counted, changed after them', () => {
  const start = { person: { a: { size: 3 } } };
  const { kept, a, log } = heard(start);
  a.set({ size: 5, list: known('x') }, 'layout');
  expect(log).toEqual([
    ['changing', 'layout', 'a', { size: 3, list: [] }, start],
    ['a', 5],
    ['changed', kept.saved],
  ]);
});

test('a value in each home: changing for both, changed once', () => {
  const { a, log } = heard();
  a.set({ size: 5, width: 3 });
  expect(log.map((each) => (each as unknown[]).slice(0, 2))).toMatchObject([
    ['changing', 'layout'],
    ['changing', 'person'],
    ['a', 5],
    ['changed', {}],
  ]);
});

test('Default, the same content, a value that does not fit, the page', () => {
  const { a, log } = heard({ layout: { a: { size: 5 } } });
  expect(() => a.set({ size: 6, width: 'x' })).toThrow();
  a.set({ size: 5 });
  a.setDefaults({ width: 7 });
  expect(log.splice(0)).toEqual([['a', 5]]);
  a.set({ size: undefined });
  expect(log[0]).toEqual(['changing', 'layout', 'a', {}, { layout: { a: { size: 5 } } }]);
});

test('replace: saved is the new one and nobody has heard, then every module, also one with the same value', () => {
  const { kept, a, b, log } = heard({ layout: { a: { size: 5 }, b: { size: 5 } } });
  const tell = kept.replace({ layout: { b: { size: 5 } } });
  expect([kept.saved, log]).toEqual([{ layout: { b: { size: 5 } } }, []]);
  tell();
  expect(log).toEqual([
    ['a', 1],
    ['b', 5],
  ]);
  expect([a.store.current.opened, b.store.current.opened]).toEqual([1, 1]);
  expect([a.store.current.from.size, b.store.current.from.size]).toEqual(['page', 'layout']);
});

test('replace: the first listener that hears of it finds the new values in every module', () => {
  const { kept, a, b } = heard({ layout: { b: { size: 5 } } });
  const seen: unknown[] = [];
  a.store.watch(() => seen.push(b.store.current.now.size, b.store.current.opened));
  kept.replace({ layout: { a: { size: 7 }, b: { size: 9 } } })();
  expect(seen).toEqual([9, 1]);
});

test('a listener that throws after a set: changing and changed have both come', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { a, log } = heard();
  a.store.watch(() => {
    throw new Error('boom');
  });
  a.set({ size: 5 });
  expect(log.map((each) => (each as unknown[])[0])).toEqual(['changing', 'a', 'changed']);
  error.mockRestore();
});

test('[] in the place of {} is another content', () => {
  const { settings, now } = setup({ layout: { a: { list: [] } } });
  expect(() => settings.set({ list: {} })).toThrow('needs a list');
  expect(now().list).toEqual([]);
});
