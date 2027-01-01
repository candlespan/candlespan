import { expect, test, vi } from 'vitest';
import { Catalog, type Found } from '../../../src/indicators/catalog.ts';
import type { LaterIndicator } from '../../../src/indicators/later.ts';
import type { IndicatorSource, SourceState } from '../../../src/indicators/source.ts';
import { rsi, sma } from '../../../src/indicators.ts';
import { fakeLater } from '../../helpers/fake-later.ts';
import { FakeSource } from '../../helpers/fake-source.ts';

const MISSING = { text: 'no longer in your list' };
const MINE = { text: 'My list' };
const PROBLEM = { text: 'the server says {code}', values: { code: 503 } };
const NOTE = { text: 'has an error' };

const study = (id: string, changes: Partial<LaterIndicator> = {}) =>
  fakeLater({ id, name: `Name of ${id}`, ...changes }).study;
/** One group with these. */
const groupsOf = (...indicators: LaterIndicator[]): SourceState['groups'] => [{ title: MINE, indicators }];
const unfinished = (id: string) => ({ id, name: `Name of ${id}`, note: NOTE });

/** What the catalog says about each change is in `heard`, and what it reports in `errors`. */
function catalogOf(...available: Parameters<Catalog['set']>[0]) {
  const heard: Found['is'][] = [];
  const errors: string[] = [];
  const catalog = new Catalog(
    () => heard.push(catalog.find('list:a').is),
    (cause) => errors.push(String(cause)),
  );
  catalog.set(available);
  return { catalog, heard, errors };
}

test('find, in each state', () => {
  const [a, b] = [study('list:a'), study('list:b')];
  const cases: [title: string, state: Partial<SourceState>, says: object][] = [
    ['loading', { status: 'loading' }, { is: 'loading' }],
    ['loading with a problem', { problem: PROBLEM }, { is: 'loading' }],
    ['failed with a reason', { status: 'failed', problem: PROBLEM }, { is: 'not loaded', reason: PROBLEM }],
    ['failed without one', { status: 'failed' }, { is: 'not loaded', reason: null }],
    ['ready with it', { status: 'ready', groups: groupsOf(b, a) }, { is: 'there', definition: { id: 'list:a' } }],
    ['ready with it and a problem', { status: 'ready', groups: groupsOf(a), problem: PROBLEM }, { is: 'there' }],
    ['in the second group', { status: 'ready', groups: [...groupsOf(b), ...groupsOf(a)] }, { is: 'there' }],
    ['ready without it', { status: 'ready', groups: groupsOf(b) }, { is: 'missing', says: MISSING }],
    [
      'ready without it, and with a problem',
      { status: 'ready', groups: groupsOf(b), problem: PROBLEM },
      { is: 'not loaded', reason: PROBLEM },
    ],
    ['loading again with the old list', { status: 'loading', groups: groupsOf(a) }, { is: 'there' }],
    ['loading again, and it was not in the old list', { status: 'loading', groups: groupsOf(b) }, { is: 'loading' }],
    ['failed with the old list', { status: 'failed', groups: groupsOf(a) }, { is: 'there' }],
    [
      'unfinished',
      { status: 'ready', groups: [{ title: MINE, indicators: [b], unfinished: [unfinished('list:a')] }] },
      { is: 'unfinished', name: 'Name of list:a', note: NOTE },
    ],
    [
      'unfinished while it loads again',
      { groups: [{ title: MINE, indicators: [], unfinished: [unfinished('list:a')] }] },
      { is: 'unfinished' },
    ],
  ];
  for (const [title, state, says] of cases) {
    const source = new FakeSource();
    Object.assign(source.state, state);
    const { catalog, errors } = catalogOf(sma, source);
    expect(catalog.find('list:a'), title).toMatchObject(says);
    expect(errors, title).toEqual([]);
  }
  const { catalog } = catalogOf(sma, new FakeSource());
  for (const id of ['acme:a', 'sma', '']) {
    expect(catalog.find(id)).toEqual({ is: 'unknown' });
  }
});

test('each source is asked for its own ids, and the groups stand in the order of `available`', () => {
  const [mine, broker] = [new FakeSource(), new FakeSource('acme:')];
  mine.set({
    status: 'ready',
    groups: [
      { title: MINE, indicators: [study('list:a')] },
      { title: { text: 'Old' }, indicators: [] },
    ],
  });
  broker.set({ status: 'ready', groups: groupsOf(study('acme:a'), study('acme:b')) });
  const { catalog } = catalogOf(broker, sma, mine, rsi);
  const shown = () =>
    catalog.groups.map(({ title, indicators, source, status }) => [
      title?.text ?? null,
      indicators.map(({ id }) => id),
      source,
      status,
    ]);
  expect(shown()).toEqual([
    [null, ['sma', 'rsi'], null, 'ready'],
    ['My list', ['acme:a', 'acme:b'], broker, 'ready'],
    ['My list', ['list:a'], mine, 'ready'],
  ]);
  expect(catalog.find('acme:b')).toMatchObject({ is: 'there', definition: { id: 'acme:b' } });
  // The old list stays until the new one is there.
  const before = shown();
  for (const status of ['loading', 'failed'] as const) {
    broker.set({ status });
    expect(shown()).toEqual(before);
  }
  broker.set({ status: 'loading', groups: [] });
  mine.set({ status: 'failed', groups: [{ title: MINE, indicators: [], unfinished: [unfinished('list:a')] }] });
  expect(shown()).toEqual([
    [null, ['sma', 'rsi'], null, 'ready'],
    [null, [], broker, 'loading'],
    [null, [], mine, 'not loaded'],
  ]);
  broker.set({ status: 'ready' });
  catalog.set([broker, mine]);
  expect(shown()).toEqual([[null, [], mine, 'not loaded']]);
});

test('two sources with one prefix, a single indicator with the prefix of a source: throws, and the old list still counts', () => {
  const source = new FakeSource();
  source.set({ status: 'ready', groups: groupsOf(study('list:a')) });
  const { catalog, errors } = catalogOf(sma, source);
  const [first, second] = [new FakeSource('acme:'), new FakeSource('acme:')];
  const wrong: [available: unknown[], message: string][] = [
    [[first, second], 'Two lists in "available" have ids that begin with "acme:"'],
    [[first, first], 'Two lists in "available" have ids that begin with "acme:"'],
    // Which of the two would "acme:old:1" be of?
    [[first, new FakeSource('acme:old:')], 'Two lists in "available" have ids that begin with "acme:old:"'],
    [[new FakeSource('acme:old:'), first], 'Two lists in "available" have ids that begin with "acme:old:"'],
    [[first, study('acme:a')], 'Indicator "acme:a" has the prefix "acme:" of a list'],
    [[{ ...sma, id: 'acme:a' }, first], 'Indicator "acme:a" has the prefix "acme:" of a list'],
    [[new FakeSource('')], 'A list in "available" needs a prefix for its ids'],
    [[{ ...first, prefix: 5 }], 'A list in "available" needs a prefix for its ids'],
  ];
  for (const [available, message] of wrong) {
    expect(() => catalog.set(available as IndicatorSource[])).toThrow(message);
    expect(first.watchers + second.watchers).toBe(0);
    expect(source.watchers).toBe(1);
    expect(catalog.find('list:a').is).toBe('there');
    expect(catalog.groups).toHaveLength(2);
  }
  expect(errors).toEqual([]);
});

test('one source in the old and the new list is watched once, one that is gone not at all', () => {
  const [mine, broker] = [new FakeSource(), new FakeSource('acme:')];
  const { catalog, heard } = catalogOf(mine, broker);
  expect([mine.watchers, broker.watchers]).toEqual([1, 1]);
  catalog.set([sma, mine]);
  expect([mine.watchers, broker.watchers]).toEqual([1, 0]);
  expect(catalog.find('acme:a')).toEqual({ is: 'unknown' });
  broker.set({ status: 'ready' });
  expect(heard).toEqual([]);
  mine.set({ status: 'failed' });
  expect(heard).toEqual(['not loaded']);
  catalog.destroy();
  expect(mine.watchers).toBe(0);
  expect(catalog.groups).toEqual([]);
});

test('a source that still calls after its end is not heard, and one that calls while it is watched does no harm', () => {
  const listeners: (() => void)[] = [];
  const source = new FakeSource();
  source.watch = (listener) => {
    listeners.push(listener);
    source.state = { ...source.state, status: 'ready' };
    listener();
    return () => {};
  };
  const { catalog, heard, errors } = catalogOf(source);
  expect(heard).toEqual([]);
  expect(catalog.find('list:a').is).toBe('missing');
  catalog.destroy();
  source.state = { ...source.state, status: 'failed' };
  listeners[0]!();
  expect([heard, errors]).toEqual([[], []]);
});

test('the same object of a study in a new state is the same definition', () => {
  const source = new FakeSource();
  const a = study('list:a');
  source.set({ status: 'ready', groups: groupsOf(a) });
  const { catalog } = catalogOf(source);
  const definition = () => (catalog.find('list:a') as Extract<Found, { is: 'there' }>).definition;
  const before = definition();
  source.set({ groups: groupsOf(study('list:b'), a) });
  expect(definition()).toBe(before);
  expect(catalog.groups[0]!.indicators[1]).toBe(before);
  source.set({ groups: groupsOf({ ...a }) });
  expect(definition()).not.toBe(before);
});

test('changed comes once per state, and not for the same object', () => {
  const source = new FakeSource();
  const { heard } = catalogOf(source);
  source.tell();
  expect(heard).toEqual([]);
  source.set({ status: 'ready', groups: groupsOf(study('list:a')) });
  source.tell();
  expect(heard).toEqual(['there']);
  source.set({ groups: [] });
  expect(heard).toEqual(['there', 'missing']);
});

const boom = () => {
  throw new Error('boom');
};
/** A list that is ready and has `list:good` besides this. */
const withGood = (...others: unknown[]): Partial<SourceState> => ({
  status: 'ready',
  groups: groupsOf(...(others as LaterIndicator[]), study('list:good')),
});
const withUnfinished =
  (...entries: object[]) =>
  (source: FakeSource) =>
    source.set({
      status: 'ready',
      groups: [{ title: MINE, indicators: [study('list:good')], unfinished: entries as never }],
    });

const broken: [title: string, change: (source: FakeSource) => void, good: Found['is'], error: string][] = [
  [
    'watch throws',
    (source) => (source.set(withGood()), (source.watch = boom)),
    'not loaded',
    'The list "list:" cannot be watched: boom',
  ],
  [
    'watch returns nothing',
    (source) => (source.set(withGood()), Object.assign(source, { watch() {} })),
    'not loaded',
    'The list "list:" cannot be watched: "watch" has to return a function',
  ],
  [
    'state throws',
    (source) => Object.defineProperty(source, 'state', { get: boom }),
    'not loaded',
    'The list "list:" cannot be read: boom',
  ],
  [
    'no state',
    (source) => Object.assign(source, { state: undefined }),
    'not loaded',
    'The list "list:" cannot be read',
  ],
  [
    'null as the state',
    (source) => Object.assign(source, { state: null }),
    'not loaded',
    'The list "list:" cannot be read',
  ],
  [
    'groups null',
    (source) => source.set({ status: 'ready', groups: null as never }),
    'not loaded',
    'The list "list:" cannot be read',
  ],
  [
    'an unknown status',
    (source) => source.set({ ...withGood(), status: 'done' as never }),
    'not loaded',
    'its state has a wrong shape',
  ],
  [
    'a text for `missing`',
    (source) => source.set({ ...withGood(), missing: 'gone' as never }),
    'not loaded',
    'its state has a wrong shape',
  ],
  [
    'a text for `problem`',
    (source) => source.set({ ...withGood(), problem: '503' as never }),
    'not loaded',
    'its state has a wrong shape',
  ],
  [
    'a group without a title',
    (source) => source.set({ status: 'ready', groups: [{ indicators: [] } as never] }),
    'not loaded',
    'its state has a wrong shape',
  ],
  [
    'a group without indicators',
    (source) => source.set({ status: 'ready', groups: [{ title: MINE } as never] }),
    'not loaded',
    'The list "list:" cannot be read',
  ],
  [
    'a study without run',
    (source) => source.set(withGood(study('list:a', { run: undefined as never }))),
    'there',
    'An indicator of the list "list:" is left out: Indicator "list:a": needs the function run',
  ],
  [
    'a study that is null',
    (source) => source.set(withGood(null)),
    'there',
    'An indicator of the list "list:" is left out',
  ],
  [
    'a study that throws',
    (source) =>
      source.set(
        withGood({
          get id() {
            return boom();
          },
        }),
      ),
    'there',
    'An indicator of the list "list:" is left out: boom',
  ],
  [
    'a wrong prefix',
    (source) => source.set(withGood(study('a'))),
    'there',
    'An indicator of the list "list:" is left out: Indicator "a": its id does not begin with "list:"',
  ],
  [
    'an id twice',
    (source) => source.set(withGood(study('list:a'), study('list:a'))),
    'there',
    'An indicator of the list "list:" is left out: Indicator "list:a": its id is there twice',
  ],
  [
    'unfinished without a note',
    withUnfinished({ id: 'list:a', name: 'A' }),
    'there',
    'is left out: Indicator "list:a": needs a name and a note',
  ],
  [
    'unfinished without a name',
    withUnfinished({ id: 'list:a', note: NOTE }),
    'there',
    'is left out: Indicator "list:a": needs a name and a note',
  ],
  [
    'unfinished twice',
    withUnfinished(unfinished('list:a'), unfinished('list:a')),
    'there',
    'is left out: Indicator "list:a": its id is there twice',
  ],
];
for (const [title, change, good, error] of broken) {
  test(`broken: ${title}`, () => {
    const [source, other] = [new FakeSource(), new FakeSource('acme:')];
    other.set({ status: 'ready', groups: groupsOf(study('acme:a')) });
    change(source);
    const { catalog, errors } = catalogOf(source, other);
    for (let i = 0; i < 10; i++) {
      // Another state with the same content, if it has any.
      if (!Object.getOwnPropertyDescriptor(source, 'state')!.get && source.state) {
        source.set({});
      } else {
        source.tell();
      }
      catalog.set([source, other]);
    }
    expect(errors).toEqual([expect.stringContaining(error)]);
    expect(catalog.find('list:good').is).toBe(good);
    expect(catalog.find('acme:a').is).toBe('there');
    catalog.destroy();
    expect(errors).toHaveLength(1);
  });
}

test('the first of two studies with one id counts, and a study before a note about it', () => {
  const source = new FakeSource();
  const first = study('list:a', { name: 'First' });
  source.set({
    status: 'ready',
    groups: [
      { title: MINE, indicators: [], unfinished: [unfinished('list:a')] },
      ...groupsOf(first, study('list:a', { name: 'Second' })),
    ],
  });
  const { catalog, errors } = catalogOf(source);
  expect(catalog.find('list:a')).toMatchObject({ is: 'there', definition: { name: 'First' } });
  expect(catalog.groups.map(({ indicators }) => indicators.length)).toEqual([1]);
  expect(errors).toHaveLength(1);
});

test('a study that was refused is "not loaded" and not "missing"', () => {
  const source = new FakeSource();
  source.set({ status: 'ready', groups: groupsOf(study('list:a', { lag: 5000 })) });
  const { catalog, heard } = catalogOf(source);
  expect(catalog.find('list:a')).toEqual({ is: 'not loaded', reason: null, source });
  // It is there now, and then it is really gone.
  source.set({ groups: groupsOf(study('list:a')) });
  source.set({ groups: [] });
  expect(heard).toEqual(['there', 'missing']);
});

test('a state that cannot be read any more takes the list away, and the next one that can brings it back', () => {
  const source = new FakeSource();
  source.set({ status: 'ready', groups: groupsOf(study('list:a')) });
  const { heard, errors } = catalogOf(source);
  const { state } = source;
  Object.assign(source, { state: 5 });
  source.tell();
  source.tell();
  source.state = state;
  source.tell();
  expect(heard).toEqual(['not loaded', 'there']);
  expect(errors).toHaveLength(1);
});

test('reload: of the source with this id, and what it throws is reported', () => {
  const [mine, broker] = [new FakeSource(), new FakeSource('acme:')];
  const { catalog, errors } = catalogOf(sma, mine, broker);
  for (const id of ['acme:a', 'acme:', 'sma', 'nobody:a']) {
    catalog.reload(id);
  }
  expect([mine.reloads, broker.reloads]).toEqual([0, 2]);
  mine.reload = boom;
  catalog.reload('list:a');
  expect(errors).toEqual(['Error: The list "list:" cannot be loaded again: boom']);
});

test('the end of a watch throws: reported, and the others end', () => {
  const [mine, broker] = [new FakeSource(), new FakeSource('acme:')];
  mine.watch = () => boom;
  const { catalog, errors } = catalogOf(mine, broker);
  catalog.destroy();
  expect(broker.watchers).toBe(0);
  expect(errors).toEqual(['Error: The list "list:" cannot be left: boom']);
});

/** A catalog whose page answers each report with this. */
function catalogThatAnswers(answer: (catalog: Catalog) => void) {
  const heard: Found['is'][] = [];
  const errors: string[] = [];
  const catalog: Catalog = new Catalog(
    () => heard.push(catalog.find('list:a').is),
    (cause) => {
      errors.push(String(cause));
      if (errors.length < 10) {
        answer(catalog);
      }
    },
  );
  return { catalog, heard, errors };
}
const tooSlow = (id: string) => study(id, { lag: 5000 });

test('onError takes an indicator back: the state of before does not come again, and `changed` hears only of the new one', () => {
  const source = new FakeSource();
  source.set({ status: 'ready', groups: groupsOf(study('list:a')) });
  const { catalog, heard, errors } = catalogThatAnswers(() =>
    source.set({ groups: [{ title: MINE, indicators: [], unfinished: [unfinished('list:a')] }] }),
  );
  catalog.set([source]);
  source.set({ groups: groupsOf(study('list:a'), tooSlow('list:b')) });
  expect(heard).toEqual(['unfinished']);
  expect(catalog.find('list:a').is).toBe('unfinished');
  expect(catalog.groups).toEqual([]);
  expect(errors).toHaveLength(1);
});

test('onError brings a state that can be read: it counts', () => {
  const source = new FakeSource();
  const { catalog, heard } = catalogThatAnswers(() =>
    source.set({ status: 'ready', groups: groupsOf(study('list:a')) }),
  );
  catalog.set([source]);
  source.set({ groups: null as never });
  expect(heard).toEqual(['there']);
  expect(catalog.find('list:a').is).toBe('there');
});

test('onError causes another state with the same fault: reported once', () => {
  const source = new FakeSource();
  source.set({ status: 'ready', groups: groupsOf(tooSlow('list:a')) });
  const { catalog, errors } = catalogThatAnswers(() => source.set({}));
  catalog.set([source]);
  expect(errors).toEqual([expect.stringContaining('An indicator of the list "list:" is left out')]);
});

test('the list changes while it is set: nothing is watched that is not in it any more', () => {
  const [mine, broker] = [new FakeSource(), new FakeSource('acme:')];
  const watch = mine.watch.bind(mine);
  // A source may begin to load with it.
  broker.watch = vi.fn(broker.watch);

  const { catalog } = catalogOf();
  mine.watch = (listener) => (catalog.destroy(), watch(listener));
  catalog.set([mine, broker]);
  expect(mine.watchers, 'destroy in `watch`').toBe(0);
  expect(broker.watch, 'destroy in `watch`').not.toHaveBeenCalled();

  mine.watch = boom;
  const answering = catalogThatAnswers((each) => each.set([sma]));
  answering.catalog.set([mine, broker]);
  expect(broker.watch, 'another list in onError').not.toHaveBeenCalled();
  expect(answering.catalog.groups).toHaveLength(1);

  const ending = catalogOf();
  mine.watch = () => () => ending.catalog.set([]);
  ending.catalog.set([mine]);
  ending.catalog.set([broker]);
  expect(broker.watch, 'another list at the end of a watch').not.toHaveBeenCalled();
});

test('onError ends the chart: `changed` is not called any more', () => {
  const source = new FakeSource();
  const { catalog, heard } = catalogThatAnswers((each) => each.destroy());
  catalog.set([source]);
  source.set({ status: 'ready', groups: groupsOf(tooSlow('list:a')) });
  expect(heard).toEqual([]);
  expect(source.watchers).toBe(0);
});

test('a list that was not read yet is loading, and not a failed one', () => {
  const [mine, broker] = [new FakeSource(), new FakeSource('acme:')];
  const watch = broker.watch.bind(broker);
  broker.set({ status: 'ready', groups: groupsOf(study('acme:a')) });
  broker.watch = (listener) => (mine.set({ status: 'ready' }), watch(listener));
  const heard: Found['is'][] = [];
  const catalog: Catalog = new Catalog(
    () => heard.push(catalog.find('acme:a').is),
    () => {},
  );
  catalog.set([mine, broker]);
  expect(heard).toEqual(['loading']);
  expect(catalog.find('acme:a').is).toBe('there');
});
