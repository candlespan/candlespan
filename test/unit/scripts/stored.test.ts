import { expect, test } from 'vitest';
import { checkedScript } from '../../../src/scripts/stored.ts';
import { stored } from '../../helpers/scripts/stored.ts';

const { program } = stored();
const { definition } = program!;
const color = { type: 'color', label: 'Color', default: '#3b82f6' };
const many = (count: number, value: unknown) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`n${i}`, value]));
/** A script whose program, or its definition, has something else in it. */
const withProgram = (changes: object) => ({ ...stored(), program: { ...program, ...changes } });
const fill = { between: ['quick', 'calm'], color: 'color' };
const withDefinition = (changes: object) => withProgram({ definition: { ...definition, ...changes } });
const throwing = (member: string, base: object = {}) =>
  Object.defineProperty({ ...base }, member, {
    enumerable: true,
    get: () => {
      throw new Error(`no ${member}`);
    },
  });
const revoked = () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
};
const flawOf = (value: unknown) => {
  const checked = checkedScript(value);
  return 'flaw' in checked ? checked.flaw : null;
};
const usable = (value: unknown) => {
  const checked = checkedScript(value);
  if ('flaw' in checked) {
    throw new Error(checked.flaw);
  }
  return checked;
};

test('a script that is right: a copy with the same content, frozen in each part', () => {
  const given = stored({ author: 'Anna' });
  const { script, unfinished } = usable(given);
  expect(unfinished).toBeNull();
  expect(script).toEqual(given);
  const { inputs, plots } = script.program!.definition;
  for (const part of [script, script.program, script.program!.definition, inputs, inputs.fast, plots, plots.quick]) {
    expect(Object.isFrozen(part)).toBe(true);
  }
  expect(inputs).not.toBe(given.program!.definition.inputs);
});

const wrong: [title: string, value: unknown, member: string][] = [
  ['id "x"', { ...stored(), id: 'x' }, '"id"'],
  ['id 5', { ...stored(), id: 5 }, '"id"'],
  ['version 0', { ...stored(), version: 0 }, '"version"'],
  ['version 1.5', { ...stored(), version: 1.5 }, '"version"'],
  ['version "3"', { ...stored(), version: '3' }, '"version"'],
  ['versionId 5', { ...stored(), versionId: 5 }, '"versionId"'],
  ['versionId ""', { ...stored(), versionId: '' }, '"versionId"'],
  ['basedOn 5', { ...stored(), basedOn: 5 }, '"basedOn"'],
  ['name {}', { ...stored(), name: {} }, '"name"'],
  ['name ""', { ...stored(), name: '' }, '"name"'],
  ['author 5', { ...stored(), author: 5 }, '"author"'],
  ['author ""', { ...stored(), author: '' }, '"author"'],
  ['source 5', { ...stored(), source: 5 }, '"source"'],
  ['no program and no null', { ...stored(), program: undefined }, '"program"'],
  ['program {}', { ...stored(), program: {} }, '"program.format"'],
  ['format "1"', withProgram({ format: '1' }), '"program.format"'],
  ['format 1.5', withProgram({ format: 1.5 }), '"program.format"'],
  ['no version of the program', withProgram({ version: undefined }), '"program.version"'],
  ['no code', withProgram({ code: null }), '"program.code"'],
  ['code of 250,001 characters', withProgram({ code: ' '.repeat(250_001) }), '"program.code"'],
  ['no definition', withProgram({ definition: undefined }), '"program.definition"'],
  ['inputs null', withDefinition({ inputs: null }), '"inputs"'],
  ['plots null', withDefinition({ plots: null }), '"plots"'],
  ['65 inputs', withDefinition({ inputs: many(65, color) }), '"inputs"'],
  ['33 plots', withDefinition({ plots: many(33, { type: 'columns' }) }), '"plots"'],
  ['33 levels', withDefinition({ levels: Array(33).fill(1) }), '"levels"'],
  ['33 fills', withDefinition({ fills: Array(33).fill(fill) }), '"fills"'],
];
for (const [title, value, member] of wrong) {
  test(`each wrong member: its name in the flaw: ${title}`, () => {
    expect(flawOf(value)).toContain(`${member} has to `);
  });
}

test('the flaw names the script and its version', () => {
  expect(flawOf({ ...stored(), version: 0 })).toBe('"script:4f1c" (v3): "version" has to be a whole number from 1 on');
});

test('as much as is allowed', () => {
  for (const value of [
    withProgram({ code: ' '.repeat(250_000) }),
    withDefinition({ inputs: many(64, color) }),
    withDefinition({ plots: many(32, { type: 'columns' }) }),
    withDefinition({ plots: { ...definition.plots, turn: { type: 'mark' } } }),
    withDefinition({ levels: Array(32).fill(1) }),
    withDefinition({ fills: Array(32).fill(fill) }),
    { ...stored(), basedOn: null, source: null, author: 'ACME' },
  ]) {
    expect(usable(value).unfinished).toBeNull();
  }
});

const newer = 'needs a newer version of this page';
const unfinished: [title: string, value: unknown, note: string][] = [
  ['no program', { ...stored(), program: null }, 'has an error'],
  [
    'format 2 with a definition that nobody can read',
    { ...stored(), program: throwing('definition', { format: 2 }) },
    newer,
  ],
  [
    'an input "file"',
    withDefinition({ inputs: { ...definition.inputs, on: { type: 'file', label: 'On', default: true } } }),
    newer,
  ],
  ['a plot "area"', withDefinition({ plots: { ...definition.plots, turn: { type: 'area' } } }), newer],
  // The newer page can have other limits too.
  ['an input "file" between 65', withDefinition({ inputs: { ...many(64, color), on: { type: 'file' } } }), newer],
  // No name of a kind that every object has.
  ['a plot "constructor"', withDefinition({ plots: { turn: { type: 'constructor' } } }), newer],
];
for (const [title, value, note] of unfinished) {
  test(`unfinished: ${title}`, () => {
    const { script, unfinished } = usable(value);
    expect(unfinished).toEqual({ text: note });
    expect(script).toMatchObject({ id: 'script:4f1c', version: 3, versionId: 'v3', name: 'Two averages' });
  });
}

test('its fills and what stands below its name are kept, the text not too long', () => {
  const { fills, description } = usable(withDefinition({ fills: [fill], description: 'x'.repeat(101) })).script.program!
    .definition;
  expect([fills, Object.isFrozen(fills), description]).toEqual([[fill], true, 'x'.repeat(100)]);
});

test('a switch, a choice and a price are known, and the words of a choice are frozen and not too long', () => {
  const kind = {
    type: 'choice',
    label: 'Kind',
    options: ['simple', 'fast'],
    default: 'fast',
    labels: { fast: 'x'.repeat(100) },
  };
  const inputs = {
    on: { type: 'switch', label: 'On', default: true },
    kind,
    price: { type: 'source', label: 'Price', default: 'close' },
  };
  const { script, unfinished } = usable(withDefinition({ inputs, plots: { value: { type: 'columns' } } }));
  expect(unfinished).toBeNull();
  const found = script.program!.definition.inputs;
  expect(found).toEqual({ ...inputs, kind: { ...kind, labels: { fast: 'x'.repeat(60) } } });
  expect(Object.isFrozen((found.kind as typeof kind).options)).toBe(true);
});

test('nothing is said of a program whose format is not known', () => {
  expect(usable(withProgram({ format: 2 })).script.program).toBeNull();
});

test('an input or a plot without a kind is broken and not newer: the list of the indicators refuses it', () => {
  for (const each of [null, 5, {}, { type: 7 }]) {
    expect(usable(withDefinition({ inputs: { length: each } })).unfinished).toBeNull();
    expect(usable(withDefinition({ plots: { value: each } })).unfinished).toBeNull();
  }
});

test('a getter that throws, a proxy: a flaw and no throw', () => {
  for (const member of Object.keys(stored())) {
    expect(flawOf(throwing(member, stored()))).toContain(`no ${member}`);
  }
  // Of a script that is there twice this one takes the other one with it.
  expect(checkedScript(throwing('name', stored()))).toMatchObject({ id: 'script:4f1c' });
  for (const member of Object.keys(program!)) {
    expect(flawOf({ ...stored(), program: throwing(member, program!) })).toContain(`no ${member}`);
  }
  expect(flawOf(withDefinition({ inputs: throwing('fast') }))).toContain('no fast');
  for (const value of [
    revoked(),
    { ...stored(), id: revoked() },
    { ...stored(), program: revoked() },
    withProgram({ definition: revoked() }),
    withDefinition({ plots: revoked() }),
  ]) {
    expect(flawOf(value)).toEqual(expect.any(String));
  }
  const circle: Record<string, unknown> = {};
  circle.self = circle;
  expect(flawOf(withDefinition({ range: circle }))).toEqual(expect.any(String));
  for (const value of [null, undefined, 5, 'script:4f1c', () => {}]) {
    expect(flawOf(value)).toBe('a script has to be an object');
  }
});

test('one object in many places: refused at once, and not written out first', () => {
  // Counted and not timed: a busy machine is no failure.
  let reads = 0;
  const counted = (value: unknown[]) => new Proxy(value, { get: (target, key) => (reads++, Reflect.get(target, key)) });
  let bomb: unknown = 'x';
  for (let i = 0; i < 24; i++) {
    bomb = counted([bomb, bomb]);
  }
  for (const value of [
    withDefinition({ range: bomb }),
    withDefinition({ inputs: { length: bomb } }),
    withDefinition({ plots: { line: { type: 'line', label: bomb } } }),
    { ...stored(), id: bomb },
    { ...stored(), versionId: bomb },
    withDefinition({ range: 'x'.repeat(200_000) }),
  ]) {
    expect(flawOf(value)).toEqual(expect.any(String));
    expect(flawOf(value)!.length).toBeLessThan(200);
  }
  // Written out, one of them alone takes 33 million.
  expect(reads).toBeLessThan(2_000_000);
});

test('each member is read once, so nothing is another one after the check', () => {
  const reads: string[] = [];
  const counting = <T extends object>(object: T, path = ''): T =>
    new Proxy(object, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key);
        if (Object.hasOwn(target, key)) {
          reads.push(`${path}${String(key)}`);
        }
        return typeof value === 'object' && value !== null ? counting(value, `${path}${String(key)}.`) : value;
      },
    });
  const given = { ...stored(), author: 'Anna' };
  expect(usable(counting(given)).script).toEqual(given);
  expect(reads).toContain('program.definition.inputs.fast.label');
  expect(reads.length).toBe(new Set(reads).size);
});

test('what we do not know of a script is left out, a name and a label of 100 characters are cut to 60', () => {
  const long = 'n'.repeat(100);
  const short = 'n'.repeat(60);
  const { fast } = definition.inputs;
  const { script } = usable({
    ...withDefinition({
      id: 'sma',
      name: 'SMA',
      credit: { text: 'by ACME' },
      inputs: { ...definition.inputs, fast: { ...fast, label: long }, label: { ...fast, label: long } },
    }),
    name: long,
    author: long,
    owner: 'u1',
  });
  expect(Object.keys(script).sort()).toEqual([...Object.keys(stored()), 'author'].sort());
  expect(script).toMatchObject({ name: short, author: short });
  const { inputs, ...others } = script.program!.definition;
  expect(others).toEqual({ pane: 'main', plots: definition.plots, history: 'all' });
  expect(inputs).toEqual({ ...definition.inputs, fast: { ...fast, label: short }, label: { ...fast, label: short } });
});

test('a name, an author and a label have no sign that turns the word "script" after them around', () => {
  const { fast } = definition.inputs;
  const { script } = usable({
    ...withDefinition({ inputs: { ...definition.inputs, fast: { ...fast, label: '\u202dFast' } } }),
    name: 'RSI \u202e',
    author: 'A\u2067CME\n',
  });
  expect(script).toMatchObject({
    name: 'RSI ',
    author: 'ACME',
    program: { definition: { inputs: { fast: { label: 'Fast' } } } },
  });
  expect(flawOf(stored({ name: '\u202e' }))).toContain('"name"');
});

test('a server that writes empty objects as lists, as PHP does', () => {
  const kind = { type: 'choice', label: 'Kind', default: '0', options: ['0', '1'], labels: ['A', 'B'] };
  const { script } = usable(withDefinition({ inputs: { kind }, levels: [], fills: [] }));
  expect(script.program!.definition).toMatchObject({
    inputs: { kind: { options: ['0', '1'], labels: { 0: 'A', 1: 'B' } } },
    levels: [],
    fills: [],
  });
  const { inputs } = usable(withDefinition({ inputs: [] })).script.program!.definition;
  expect([Array.isArray(inputs), inputs]).toEqual([false, {}]);
});

test('a text is no longer than one that can be saved', () => {
  const large = 'x'.repeat(200_001);
  for (const changes of [{ source: large }, { runningSource: large }]) {
    expect(flawOf(stored(changes))).toContain('at most 200000 characters');
  }
});

test('a name is not cut in the middle of an emoji', () => {
  expect(usable(stored({ name: `${'n'.repeat(59)}🚀` })).script.name).toBe('n'.repeat(59));
  expect(usable(stored({ name: `${'n'.repeat(58)}🚀🚀` })).script.name).toBe(`${'n'.repeat(58)}🚀`);
});

test('null for an author, as a database has it, is no author', () => {
  expect(usable({ ...stored(), author: null }).script.author).toBeUndefined();
});
