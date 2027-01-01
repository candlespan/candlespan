import { expect, test } from 'vitest';
import { readSaved } from '../../../src/chart/saved-text.ts';
import { KeptSettings } from '../../../src/host/kept-settings.ts';
import { numbers } from '../../helpers/numbers.ts';

const tableOf = (max = 10) => ({
  size: { type: 'number', label: 'Size', default: 1, min: 0, max },
  width: { type: 'integer', label: 'Width', default: 2, home: 'person' },
});

function setup(saved: unknown, max?: number) {
  const reports: string[] = [];
  const kept = new KeptSettings(readSaved(saved, () => {}));
  const settings = kept.open('a', tableOf(max), (error) => reports.push(error.message));
  return { kept, settings, reports, now: () => settings.store.current.now };
}

test('a stored value beyond the limits: the default counts, it stays, and is reported once', () => {
  const { kept, settings, reports, now } = setup({ layout: { a: { size: 12 } } });
  expect(now().size).toBe(1);
  for (let width = 3; width < 8; width++) {
    settings.set({ width });
  }
  expect(reports).toEqual(['The stored "size" is not used: At most 10']);
  expect(setup(JSON.parse(JSON.stringify(kept.saved)), 20).now()).toEqual({ size: 12, width: 7 });
  settings.set({ size: undefined });
  expect(kept.saved.layout).toEqual({ a: { size: 12 } });
  settings.set({ size: undefined }, 'layout');
  expect(kept.saved.layout).toBeUndefined();
});

test('the layout does not fit: the person counts, and both are read', () => {
  const { settings, reports, now } = setup({ layout: { a: { size: 12 } }, person: { a: { size: 3 } } });
  expect([now().size, settings.store.current.from.size]).toEqual([3, 'person']);
  expect(reports).toHaveLength(1);
  expect(setup({ layout: { a: { size: 12 } }, person: { a: { size: -1 } } }).reports).toEqual([
    'The stored "size" is not used: At most 10',
    'The stored "size" is not used: At least 0',
  ]);
});

test('unknown modules, settings and names come out byte by byte', () => {
  const pick = numbers(7);
  const names = ['b', 'zeta', '__proto__', 'constructor', 'size', 'neu ü', 'a.b', '7'];
  const value = (depth: number): string => {
    const kind = pick(0, depth ? 6 : 4);
    if (kind === 5) {
      return `[${Array.from({ length: pick(0, 3) }, () => value(depth - 1)).join()}]`;
    }
    if (kind === 6) {
      return record(depth - 1);
    }
    return ['null', 'true', String(pick(-99, 99) / 4), '"tex\\"t"', '""'][kind]!;
  };
  const record = (depth: number, first: string[] = []) => {
    const own = [
      ...new Set([...first, ...Array.from({ length: pick(0, 4) }, () => names[pick(0, names.length - 1)]!)]),
    ];
    return `{${own.map((name) => `${JSON.stringify(name)}:${value(depth)}`).join()}}`;
  };
  for (let run = 0; run < 300; run++) {
    const home = () =>
      `{"b":${record(2)},"a":{"other":${value(2)},"size":4,"width":3,"last":${value(1)}},"zeta":${value(2)},"__proto__":${record(1)}}`;
    const text = `{"version":${value(1)},"layout":${home()},"person":${home()},"more":${value(2)}}`;
    const { kept, settings } = setup(JSON.parse(text));
    for (let change = 0; change < 10; change++) {
      settings.set({ [pick(0, 1) ? 'size' : 'width']: pick(0, 9) }, pick(0, 1) ? 'layout' : 'person');
    }
    const without = (from: string) =>
      JSON.stringify(
        JSON.parse(from, function (this: object, key, each) {
          return 'other' in this && 'last' in this && (key === 'size' || key === 'width') ? 0 : each;
        }),
      );
    expect(without(JSON.stringify(kept.saved))).toBe(without(text));
  }
});

test.each([
  null,
  5,
  [],
  'x',
  { layout: 5 },
  { layout: { a: null } },
  { person: { a: [1] } },
  () => 1,
  { layout: { a: { size: 5n } } },
  JSON.parse(
    '{"__proto__":{"a":{"size":5}},"constructor":5,"layout":{"__proto__":{"size":5},"constructor":{"size":5}}}',
  ),
])('nonsense in the place of what is stored: %o', (saved) => {
  const { kept, settings, reports, now } = setup(saved);
  expect(now()).toEqual({ size: 1, width: 2 });
  settings.set({ size: 6, width: 7 });
  expect(now()).toEqual({ size: 6, width: 7 });
  expect([kept.of('layout', 'a').size, kept.of('person', 'a').width]).toEqual([6, 7]);
  expect(reports).toEqual([]);
});

test('names that every object has are no values', () => {
  const kept = new KeptSettings({});
  expect(kept.of('layout', 'constructor')).toEqual({});
  expect(kept.of('layout', '__proto__')).toEqual({});
  kept.put('layout', '__proto__', { size: 5 });
  expect(JSON.stringify(kept.saved)).toBe('{"layout":{"__proto__":{"size":5}}}');
  expect(kept.of('layout', '__proto__')).toEqual({ size: 5 });
});

test.each([
  [5, 'The settings have to be an object'],
  [null, 'The settings have to be an object'],
  [{ size: 5 }, '"size" has to be a field, or to have a function "read"'],
  [{ size: {} }, '"size" has to be a field, or to have a function "read"'],
  [{ size: { type: 'number', default: 1, read: 'x' } }, '"size" has to be a field, or to have a function "read"'],
  [{ constructor: { type: 'switch', default: true } }, 'A setting cannot have the name "constructor"'],
  [
    { size: { type: 'number', default: 1, home: 'user' } },
    'The home of "size" has to be "layout" or "person", got "user"',
  ],
  [{ size: { type: 'number', default: 11, max: 10 } }, 'The default of "size" cannot be used: At most 10'],
  [{ size: { type: 'slider', default: 1 } }, 'The default of "size" cannot be used: "slider" is no type of a field'],
  [{ size: { type: 'choice', default: 'x' } }, 'The default of "size" cannot be used: Not one of '],
  [{ list: { read: (value: unknown) => value } }, 'The default of "list" cannot be used: JSON has no such value'],
  [
    {
      list: {
        default: 1,
        read() {
          throw new Error('needs a list');
        },
      },
    },
    'The default of "list" cannot be used: needs a list',
  ],
])('a wrong table: %o', (table, text) => {
  const kept = new KeptSettings();
  expect(() => kept.open('a', table, () => {})).toThrow(text);
  // The name is still free.
  kept.open('a', tableOf(), () => {});
});
