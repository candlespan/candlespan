import { expect, test, vi } from 'vitest';
import { checkedLater, type LaterRequest } from '../../../src/indicators/later.ts';
import { CrashNote } from '../../../src/scripts/crash-note.ts';
import { onceEach, studyOf, type StudyOptions } from '../../../src/scripts/study.ts';
import type { Program, ScriptError, StoredScript } from '../../../src/scripts/types.ts';
import { generateBars } from '../../helpers/bars.ts';
import { FakeRunner, type FakeRun } from '../../helpers/scripts/fake-runner.ts';
import { stored } from '../../helpers/scripts/stored.ts';

const bars = generateBars(60_000);
const symbol = { id: 'acme-1', name: 'ACME', tickSize: 0.01, timezone: 'UTC', intervals: [] };

const requestOf = (count: number, changes?: Partial<LaterRequest>): LaterRequest => ({
  bars: bars.slice(0, count),
  inputs: { fast: 10, slow: 30 },
  complete: true,
  symbol,
  interval: '1h',
  ...changes,
});

/** A page: its runner, what it remembers, and the studies of its scripts. */
function pageOf(place?: { read(): string | null; write(note: string | null): void }) {
  const runner = new FakeRunner();
  const told: ScriptError[] = [];
  const blocked = new Set<string>();
  const around = {
    runner,
    crashNote: new CrashNote(place, (error) => {
      throw error;
    }),
    isBlocked: (id: string) => blocked.has(id),
    tell: onceEach((error) => told.push(error)),
  };
  const study = (changes?: Partial<StoredScript>, options?: Partial<StudyOptions>) =>
    studyOf(
      stored(changes) as StoredScript & { readonly program: Program },
      { lag: 1000, bars: 50_000, runs: 'price', blocked: false, ...options },
      around,
    );
  const { signal } = new AbortController();
  /** What a row with so many bars gets from the study, and how often the runner was called for it. */
  const ask = async (
    asked: ReturnType<typeof study>,
    count: number,
    changes?: Partial<LaterRequest>,
    answer?: unknown,
  ) => {
    const before = runner.runs.length;
    const answered = asked.run(requestOf(count, changes), signal);
    const runs = runner.runs.slice(before);
    for (const run of runs) {
      run.answer(answer);
    }
    return { answer: (await answered) as unknown, runs: runs.length };
  };
  return { runner, told, blocked, study, ask, signal };
}

const problem = (text: string, again: string, values?: object) => ({
  type: 'problem',
  problem: { text, values },
  again,
  line: null,
});
const tooSlow = problem('stopped, too slow', 'press');
const mistake = {
  type: 'problem',
  problem: { text: '{name}() needs a number, for example bar.close', values: { name: 'ema' } },
  line: 24,
  again: 'bars',
};

test('the definition: names, inputs, plots, credit, runs, lag', () => {
  const { study } = pageOf();
  const { history, ...definition } = stored().program!.definition;
  const { run, ...mine } = study();
  expect(mine).toEqual({
    id: 'script:4f1c',
    name: 'Two averages',
    ...definition,
    credit: { text: 'script' },
    runs: 'price',
    lag: 1000,
  });
  expect(mine).not.toHaveProperty('history');
  expect(study({ author: 'Anna' }, { runs: 'close', lag: 0 })).toMatchObject({
    credit: { text: 'script by {author}', values: { author: 'Anna' } },
    runs: 'close',
    lag: 0,
  });
  // The indicators take it.
  expect(checkedLater(study())).toMatchObject({ id: 'script:4f1c', name: 'Two averages' });
});

test('what a storage has put into the definition takes the place of nothing', () => {
  const program = stored().program!;
  const foreign = { id: 'ema', name: 'EMA', run: 5, runs: 'tick', lag: -1, credit: 5 };
  const { run, ...mine } = pageOf().study({
    program: { ...program, definition: { ...program.definition, ...foreign } },
  });
  expect(run).toBeTypeOf('function');
  expect(mine).toMatchObject({
    id: 'script:4f1c',
    name: 'Two averages',
    credit: { text: 'script' },
    runs: 'price',
    lag: 1000,
  });
});

test('one call goes to the runner with id, version, the bars and inputs of the request, and the signal', () => {
  const { runner, study, signal } = pageOf();
  const program = { ...stored().program!, version: 2 };
  const request = requestOf(1000, { known: 999 });
  // The newest version did not work, so an older program runs.
  void study({ program }).run(request, signal);
  expect(runner.runs).toHaveLength(1);
  const [run] = runner.runs;
  expect(run!.request).toEqual({ ...request, id: 'script:4f1c', version: 2, describe: true });
  expect(run!.request.bars).toBe(request.bars);
  expect(run!.text).toEqual({ source: stored().source });
  expect(run!.signal).toBe(signal);
});

test('what runs is made of the text that the trader can read. The stored code counts only for a script that shows none', () => {
  const { runner, study, signal } = pageOf();
  const program = { ...stored().program!, code: 'something else' };
  for (const changes of [{ program }, { program, runningSource: 'the text that worked' }, { program, source: null }]) {
    void study(changes).run(requestOf(1000), signal);
  }
  expect(runner.runs.map(({ text }) => text)).toEqual([
    { source: stored().source },
    { source: 'the text that worked' },
    { code: 'something else' },
  ]);
});

test('the stored defaults, labels and lines are those of the text: else no value is shown, and the page is told', async () => {
  const { runner, told, study, ask } = pageOf();
  const { definition, ...rest } = stored().program!;
  const isOther = {
    type: 'problem',
    problem: { text: 'its settings are not those of its text, save it again' },
    again: 'press',
    line: null,
  };
  const { fast, slow } = definition.inputs as Record<string, object>;
  const lies = [
    { ...definition, inputs: { ...definition.inputs, fast: { ...fast, default: 499 } } },
    {
      ...definition,
      inputs: { ...definition.inputs, fast: { ...fast, label: 'Slow' }, slow: { ...slow, label: 'Fast' } },
    },
    { ...definition, plots: { ...definition.plots, quick: { type: 'line', color: 'fastColor', back: 20 } } },
    { ...definition, description: 'Checked by your broker' },
  ] as Program['definition'][];
  for (const each of lies) {
    expect((await ask(study({ program: { ...rest, definition: each } }), 1000)).answer).toEqual(isOther);
  }
  expect(told).toHaveLength(1);
  // A database can give the names in another order.
  const turned = Object.fromEntries(Object.entries(definition).reverse()) as unknown as Program['definition'];
  const one = study({ program: { ...rest, definition: turned } });
  expect((await ask(one, 1000)).answer).toMatchObject({ type: 'values' });
  await ask(one, 1001);
  expect(runner.runs.slice(-2).map(({ request }) => request.describe)).toEqual([true, undefined]);
  // A script without a text shows nothing that could be another one.
  expect((await ask(study({ source: null, program: { ...rest, definition: lies[0]! } }), 1000)).answer).toMatchObject({
    type: 'values',
  });
  runner.definition = 'no JSON';
  expect((await ask(study(), 1000)).answer).toEqual(isOther);
});

test('values, more and a rejection go on untouched, also an answer that is nonsense', async () => {
  const { runner, told, study, ask, signal } = pageOf();
  for (const answer of [
    { type: 'values', values: { quick: [1], calm: [null] }, warmup: 0 },
    { type: 'more', bars: 2000 },
    5,
    null,
    'problem',
    [],
    {},
    { type: 'problem' },
    { type: 'problem', problem: null, line: 24, again: 'bars' },
    { type: 'problem', problem: { text: 5 }, line: 24, again: 'bars' },
    { type: 'problem', problem: { text: 'a {b}', values: { b: {} } }, line: 24, again: 'bars' },
    { type: 'problem', problem: { text: 'a {b}', values: 'text' }, line: 24, again: 'bars' },
  ]) {
    const got = await ask(study(), 1000, {}, answer);
    expect(got.runs).toBe(1);
    expect(got.answer).toEqual(
      answer && Object(answer).type === 'values' ? { ...Object(answer), definition: runner.definition } : answer,
    );
  }
  const failing = study().run(requestOf(1000), signal);
  runner.runs.at(-1)!.fail('down');
  await expect(failing).rejects.toBe('down');
  const unreadable = {
    get type() {
      throw new Error('trap');
    },
  };
  await expect(ask(study(), 1000, {}, unreadable)).rejects.toThrow('trap');
  expect(told).toEqual([]);
});

test('a problem with line 24, without a line, with line "24", 0 and 1.5', async () => {
  const { told, study, ask } = pageOf();
  expect((await ask(study(), 1000, {}, mistake)).answer).toEqual({
    type: 'problem',
    problem: { text: 'line {line}: {name}() needs a number, for example bar.close', values: { name: 'ema', line: 24 } },
    line: 24,
    again: 'bars',
  });
  for (const line of [undefined, null, '24', 0, 1.5, NaN, -1]) {
    expect((await ask(study(), 1000, {}, { ...mistake, line })).answer).toMatchObject({
      problem: mistake.problem,
      again: 'bars',
    });
  }
  // What the browser says is a value and no text, and may have the signs of a replacement.
  const thrown = { ...mistake, problem: { text: '{problem}', values: { problem: '$& {line}' } }, line: 1 };
  expect((await ask(study(), 1000, {}, thrown)).answer).toMatchObject({
    problem: { text: 'line {line}: {problem}', values: { problem: '$& {line}', line: 1 } },
  });
  // Without values, and with a text that has such signs itself.
  expect(
    (await ask(study(), 1000, {}, { ...thrown, problem: { text: "$& is no name, $' too" } })).answer,
  ).toMatchObject({
    problem: { text: "line {line}: $& is no name, $' too", values: { line: 1 } },
  });
  expect(told.map(({ line }) => line)).toEqual([24, null, 1, 1]);
});

test('a press while older bars are missing: the first run with all of them has it, and only that one', async () => {
  const { runner, study, ask } = pageOf();
  const asked = study();
  expect((await ask(asked, 1000, { complete: false, pressed: true })).runs).toBe(0);
  await ask(asked, 2000);
  await ask(asked, 2001);
  expect(runner.runs.map(({ request }) => request.pressed)).toEqual([true, undefined]);
});

test('blocked: no call, whatever comes; then no longer blocked: a run', async () => {
  const { told, blocked, study, ask } = pageOf();
  // A chart still has the study of before.
  const shown = study();
  blocked.add('script:4f1c');
  for (const change of [{}, { pressed: true }, { complete: false }]) {
    expect(await ask(shown, 1000, change)).toEqual({ answer: problem('stopped by your broker', 'bars'), runs: 0 });
  }
  expect((await ask(study({ id: 'script:other', versionId: 'o1' }), 1000)).runs).toBe(1);
  blocked.clear();
  expect((await ask(shown, 1000)).runs).toBe(1);
  expect(told).toEqual([]);
});

test('blocked out of the store of the note: no call, and nothing stands in the note', async () => {
  const place = placeOf();
  const { blocked, study, ask } = pageOf({
    read: place.read,
    write(note) {
      blocked.add('script:4f1c');
      place.write(note);
    },
  });
  expect(await ask(study(), 1000)).toEqual({ answer: problem('stopped by your broker', 'bars'), runs: 0 });
  expect(place.note).toBe(null);
});

test('"scripts are not available" is no stop and is not told: another row runs', async () => {
  const { told, study, ask } = pageOf();
  const unavailable = problem('scripts are not available', 'press');
  expect((await ask(study(), 1000, {}, unavailable)).answer).toEqual(unavailable);
  expect((await ask(study(), 1000)).runs).toBe(1);
  expect(told).toEqual([]);
});

const placeOf = (note: string | null = null) => {
  const place = { note, read: () => place.note, write: (note: string | null) => void (place.note = note) };
  return place;
};

test('crashed: the question, until pressed. Then one call', async () => {
  const place = placeOf('["v3"]');
  const { told, study, ask } = pageOf(place);
  const question = problem('{script} was running when the page closed. Start it again?', 'press', {
    script: 'Two averages',
  });
  for (const change of [{}, { inputs: { fast: 5, slow: 30 } }]) {
    expect(await ask(study(), 1000, change)).toEqual({ answer: question, runs: 0 });
  }
  expect((await ask(study({ versionId: 'v4' }), 1000)).runs).toBe(1);
  expect((await ask(study(), 1000, { pressed: true })).runs).toBe(1);
  expect((await ask(study(), 1000)).runs).toBe(1);
  expect(place.note).toBe(null);
  expect(told).toEqual([]);
});

test('a run stands in the note until it has ended, also if it fails', async () => {
  const place = placeOf();
  const { runner, study, signal } = pageOf(place);
  for (const [i, end] of (['answer', 'fail'] as const).entries()) {
    const answered = study({ versionId: `v${i}` }).run(requestOf(1000), signal);
    expect(place.note).toBe(`["v${i}"]`);
    runner.runs[i]![end](undefined);
    await answered.catch(() => {});
    expect(place.note).toBe(null);
  }
  vi.spyOn(runner, 'run').mockImplementation(() => {
    throw new Error('used after destroy()');
  });
  await expect(study({ versionId: 'v9' }).run(requestOf(1000), signal)).rejects.toThrow('used after destroy()');
  expect(place.note).toBe(null);
});

test('a run that ends with a mistake was the first run: the next one writes nothing', async () => {
  const place = placeOf();
  const { runner, study, ask, signal } = pageOf(place);
  await ask(study(), 1000, {}, mistake);
  void study().run(requestOf(1000), signal);
  expect(runner.runs).toHaveLength(2);
  expect(place.note).toBe(null);
});

test('two rows are too slow, one of them only waited: the run after a press stands in the note', async () => {
  const place = placeOf();
  const { runner, study, signal } = pageOf(place);
  const rows = [100, 4000].map((count) => study().run(requestOf(count), signal));
  for (const run of runner.runs) {
    run.answer(tooSlow);
  }
  await Promise.all(rows);
  expect(place.note).toBe(null);
  void study().run(requestOf(4000, { pressed: true }), signal);
  expect(runner.runs).toHaveLength(3);
  expect(place.note).toBe('["v3"]');
});

const notStarted: [title: string, end: (run: FakeRun) => void][] = [
  ['its signal aborts', (run) => run.fail(new DOMException('another symbol', 'AbortError'))],
  ['"scripts are not available"', (run) => run.answer(problem('scripts are not available', 'press'))],
  ['the sandbox dies', (run) => run.fail(new Error('scripts: the sandbox has died twice'))],
];
for (const [title, end] of notStarted) {
  test(`${title}: the script may not have started, so the next run stands in the note too`, async () => {
    const place = placeOf();
    const { runner, study, signal } = pageOf(place);
    const run = () => study().run(requestOf(1000), signal);
    const first = run();
    end(runner.runs[0]!);
    await Promise.allSettled([first]);
    expect(place.note).toBe(null);

    const second = run();
    expect(place.note).toBe('["v3"]');
    // The page ends here: the next one asks.
    const next = pageOf(placeOf(place.note));
    expect(await next.ask(next.study(), 1000)).toMatchObject({ answer: { again: 'press' }, runs: 0 });

    // It does not end: the script has had its first run.
    runner.runs[1]!.answer();
    await second;
    void run();
    expect(runner.runs).toHaveLength(3);
    expect(place.note).toBe(null);
  });
}

test('tell: once for the same mistake at 20 bars, again for another line, and for the same one in another version', async () => {
  const { told, study, ask } = pageOf();
  for (let count = 1; count <= 20; count++) {
    await ask(study(), count, {}, mistake);
  }
  expect(told).toHaveLength(1);
  await ask(study(), 21, {}, { ...mistake, line: 25 });
  await ask(study(), 21, {}, { ...mistake, problem: { ...mistake.problem, values: { name: 'sma' } } });
  await ask(study({ versionId: 'v4' }), 21, {}, mistake);
  expect(told.map(({ line, text }) => `${line} ${text.slice(0, 5)}`)).toEqual([
    '24 ema()',
    '25 ema()',
    '24 sma()',
    '24 ema()',
  ]);
});

test('tell gets the text in English with its values, the symbol by name', async () => {
  const { told, study, ask } = pageOf();
  // Version 4 did not work, so the program and its lines are those of version 3.
  await ask(study({ version: 4 }), 1000, {}, mistake);
  await ask(study({ version: 4 }), 1000, {}, tooSlow);
  const from = { id: 'script:4f1c', version: 3, symbol: 'ACME', interval: '1h' };
  expect(told).toEqual([
    { ...from, line: 24, text: 'ema() needs a number, for example bar.close' },
    { ...from, line: null, text: 'stopped, too slow' },
  ]);
});
