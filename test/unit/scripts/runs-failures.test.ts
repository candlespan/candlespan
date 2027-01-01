import { describe, expect, test } from 'vitest';
import { FORMATS, MESSAGES } from '../../../src/scripts/messages.ts';
import type { FakeFrame } from '../../helpers/scripts/fake-frame.ts';
import {
  answerOf,
  barsOf,
  NEVER,
  NOT_AVAILABLE,
  problem,
  runsSetup,
  TOO_SLOW,
  valuesOf,
} from '../../helpers/scripts/runs-setup.ts';

type Setup = ReturnType<typeof runsSetup>;
const AT = 'the sandbox at "https://broker.example/sandbox.html"';
const OLDER = `${AT} is older than this library. Replace it with the file of this release. See docs/sandbox.md`;
const SILENT =
  `nothing came from ${AT}. Is it served there? The page has to allow it with frame-src. The file must not get the ` +
  'Content-Security-Policy of the page, X-Frame-Options or frame-ancestors. An isolated page (COEP) needs two headers with it. See docs/sandbox.md';

describe('each cause: the error, one report for 20 runs, the answer, the status', () => {
  const causes: [string, (setup: Setup) => void, string][] = [
    ['silent', ({ clock }) => clock.advance(10_000), SILENT],
    [
      'refused',
      ({ frame }) => frame().refuse(),
      `the Content-Security-Policy of this page forbids ${AT}. Add its address to frame-src. See docs/sandbox.md`,
    ],
    [
      'no Worker',
      ({ frame }) => frame().unusable('worker'),
      `${AT} may not start a Worker. The server sends a Content-Security-Policy with it that is not its own. See docs/sandbox.md`,
    ],
    ['origin', ({ frame }) => frame().unusable('origin'), `${AT} is not isolated from its page. See docs/sandbox.md`],
    ['older messages', ({ frame }) => frame().hello({ messages: [MESSAGES - 1] }), OLDER],
    ['older formats', ({ frame }) => frame().hello({ formats: [] }), OLDER],
    ['hello without lists', ({ frame }) => frame().say({ is: 'hello' }), OLDER],
    [
      'unsafe',
      ({ frame, worker }) => {
        frame().hello();
        worker().says.unsafe('fetch is still there');
      },
      `${AT} does not hold in this browser: fetch is still there See docs/sandbox.md`,
    ],
  ];

  test.each(causes)('%s', async (_, fail, error) => {
    const setup = runsSetup();
    const { clock, errors, run, runs, frames, statuses } = setup;
    const before = Array.from({ length: 10 }, (_, i) => run({ id: `script:${i % 2}` }));
    fail(setup);
    const after = Array.from({ length: 10 }, () => run());
    for (const { answer } of [...before, ...after]) {
      expect(await answer()).toEqual(NOT_AVAILABLE);
    }
    expect(errors()).toEqual([error]);
    expect([runs.status, statuses.at(-1), frames.opened.length, clock.waiting]).toEqual([
      'unavailable',
      'unavailable',
      1,
      0,
    ]);
    // The same again is not told again.
    run({ pressed: true });
    fail(setup);
    expect(errors()).toEqual([error]);
    // Only the one that can still speak stays in the page.
    expect(frames.opened.map(({ there }) => there)).toEqual([false, error === SILENT]);
  });
});

test('a late hello counts', async () => {
  const { clock, frame, frames, run, runs, worker } = runsSetup();
  run();
  clock.advance(10_000);
  frame().hello();
  expect(runs.status).toBe('ready');
  const { answer } = run();
  worker().says.ready();
  worker().says.values(1, valuesOf(5));
  expect([await answer(), frames.opened.length]).toEqual([answerOf(5), 1]);
});

test('60 s after the failure a run opens a new iframe', async () => {
  const { clock, frame, frames, run, runs } = runsSetup();
  run();
  clock.advance(10_000);
  clock.advance(59_999);
  expect(await run().answer()).toEqual(NOT_AVAILABLE);
  clock.advance(1);
  const { answer } = run();
  expect([frames.opened.map(({ there }) => there), runs.status, await answer()]).toEqual([
    [false, true],
    'starting',
    NEVER,
  ]);
  // Its own 10 s begin now.
  clock.advance(9999);
  expect(await answer()).toBe(NEVER);
  frame().hello();
  expect(frame().started).toHaveLength(1);
});

test('a press opens one at once, and while that one is on its way a second press opens none', () => {
  const { frame, frames, run } = runsSetup();
  run();
  frame().unusable('worker');
  run({ pressed: true });
  run({ pressed: true });
  run();
  expect(frames.opened).toHaveLength(2);
});

test('hello with messages [1, 2] and formats [1, 2] works', () => {
  const { frame, run, runs } = runsSetup();
  run();
  frame().hello({ messages: [MESSAGES, MESSAGES + 1], formats: [...FORMATS, 2] });
  expect(runs.status).toBe('ready');
});

test('unreadable: the next run has the same answer, and no second Worker was started', async () => {
  const { frame, run } = runsSetup();
  const first = run();
  const other = run({ id: 'script:b' }, 'B');
  frame().hello();
  frame().unreadable(1, { text: 'Unexpected token', line: 4 });
  const second = run();
  const wanted = problem('Unexpected token', { line: 4, again: 'bars' });
  expect([await first.answer(), await second.answer(), await other.answer()]).toEqual([wanted, wanted, NEVER]);
  expect(frame().started).toHaveLength(2);
});

test('too slow: with "ended" comes the answer, a run with fewer bars goes to a new Worker, another version goes on', async () => {
  const { clock, frame, run, worker } = runsSetup();
  const slow = run();
  const small = run({ bars: barsOf(3) });
  const other = run({ version: 2 }, 'A2');
  frame().hello();
  worker().says.ready();
  worker('A2').says.ready();
  worker().says.begins(1);
  clock.advance(1000);
  expect([frame().ended, await slow.answer()]).toEqual([[1], NEVER]);
  frame().confirm(99);
  expect(await slow.answer()).toBe(NEVER);
  frame().confirm(1);
  expect(await slow.answer()).toEqual(TOO_SLOW);
  expect(frame().started.map(({ code }) => code)).toEqual(['A', 'A2', 'A']);
  worker().says.ready();
  worker().says.values(1, valuesOf(3));
  worker('A2').says.values(1, valuesOf(5));
  expect([await small.answer(), await other.answer()]).toEqual([answerOf(3), answerOf(5)]);
});

test('too slow: also what comes before "ended" waits for it, and a press does not', async () => {
  const { clock, frame, run, worker } = runsSetup();
  run();
  frame().hello();
  worker().says.ready();
  worker().says.begins(1);
  clock.advance(1000);
  const late = run({ bars: barsOf(6) });
  expect(frame().started).toHaveLength(1);
  run({ pressed: true });
  expect(frame().started).toHaveLength(2);
  frame().confirm(1);
  expect(await late.answer()).toEqual(TOO_SLOW);
  // The press was about that stop.
  expect(await run().answer()).toBe(NEVER);
});

test('too slow over 5 bars, heard by a row with 9: one with 6 does not begin either', async () => {
  const { clock, frame, run, worker } = runsSetup();
  const { abort } = run();
  const nine = run({ bars: barsOf(9) });
  frame().hello();
  worker().says.ready();
  worker().says.begins(1);
  abort.abort();
  clock.advance(1000);
  frame().confirm(1);
  expect([
    await nine.answer(),
    await run({ bars: barsOf(6) }).answer(),
    await run({ bars: barsOf(4) }).answer(),
  ]).toEqual([TOO_SLOW, TOO_SLOW, NEVER]);
});

test('caught for good: every run has that answer, also a pressed one after a minute, and its Worker was ended', async () => {
  const { clock, frame, run, worker } = runsSetup();
  const [first, second] = [run(), run({ inputs: { length: 3 } })];
  frame().hello();
  worker().says.ready();
  worker().says.problem(1, { text: 'gives other values each time', line: null }, true);
  const wanted = problem('gives other values each time', { again: 'bars' });
  expect([await first.answer(), await second.answer(), frame().ended]).toEqual([wanted, wanted, [1]]);
  frame().confirm(1);
  clock.advance(61_000);
  expect(await run({ pressed: true }).answer()).toEqual(wanted);
  expect(await run({}, 'A2').answer()).toBe(NEVER);
});

describe('too slow, and the row had given up before', () => {
  function givenUp({ confirms = true } = {}) {
    const setup = runsSetup();
    const { clock, frame, run, worker } = setup;
    const { abort } = run();
    frame().hello();
    worker().says.ready();
    worker().says.begins(1);
    clock.advance(500);
    abort.abort(new Error('No answer within 60 s'));
    clock.advance(500);
    if (confirms) {
      frame().confirm(1);
    } else {
      clock.advance(2000);
    }
    return setup;
  }

  test.each([{ confirms: true }, { confirms: false }])(
    'the next runs hear of it and start nothing, $confirms',
    async (options) => {
      const { frames, run } = givenUp(options);
      const count = () => frames.opened.flatMap(({ started }) => started).length;
      expect([await run({ bars: barsOf(6) }).answer(), count()]).toEqual([TOO_SLOW, 1]);
      expect([await run().answer(), count()]).toEqual([TOO_SLOW, 1]);
    },
  );

  test('one with fewer bars runs, and does not take the news away', async () => {
    const { run, worker } = givenUp();
    const fewer = run({ bars: barsOf(4) });
    worker().says.ready();
    worker().says.values(1, valuesOf(4));
    expect([await fewer.answer(), await run().answer()]).toEqual([answerOf(4), TOO_SLOW]);
  });

  test('a press runs, and so does another code', async () => {
    for (const { changes, code } of [
      { changes: { pressed: true }, code: 'A' },
      { changes: {}, code: 'other code' },
    ]) {
      const { run } = givenUp();
      expect(await run(changes, code).answer()).toBe(NEVER);
      expect(await run({}, code).answer()).toBe(NEVER);
    }
  });

  test('stopped by us and not by its time: the next run starts', async () => {
    const { frame, run, runs } = runsSetup();
    run();
    frame().hello();
    runs.stop('script:a', 1);
    frame().confirm(1);
    expect(await run().answer()).toBe(NEVER);
  });
});

test('our part is silent: that run fails, and those behind it go to a new Worker', async () => {
  const { clock, frame, run, worker } = runsSetup();
  const [first, second] = [run(), run()];
  frame().hello();
  worker().says.ready();
  clock.advance(10_000);
  expect(await first.answer()).toBe('scripts: our part of the sandbox took longer than 10 s');
  worker().says.ready();
  worker().says.values(1, valuesOf(5));
  expect([await second.answer(), frame().ended]).toEqual([answerOf(5), [1]]);
});

/** A hangs, B runs beside it, and the iframe does not end A. */
function dying() {
  const setup = runsSetup();
  const { clock, frame, run, worker } = setup;
  const [a, b] = [run(), run({ id: 'script:b' }, 'B')];
  frame().hello();
  worker('A').says.ready();
  worker('B').says.ready();
  worker('A').says.begins(1);
  clock.advance(400);
  worker('B').says.begins(1);
  return { ...setup, a, b };
}

test('the script that hung is blamed, the one beside it begins again in a new iframe and gets its values', async () => {
  const { a, b, clock, frames, frame, worker, runs } = dying();
  // A is too slow at 1000, B at 1400, and at 3000 nobody has confirmed the end of A.
  clock.advance(2599);
  expect(frames.opened).toHaveLength(1);
  clock.advance(1);
  expect(frames.opened.map(({ there }) => there)).toEqual([false, true]);
  expect([runs.status, await a.answer(), await b.answer()]).toEqual(['starting', TOO_SLOW, NEVER]);
  frame().hello();
  expect(frame().started.map(({ code }) => code)).toEqual(['B']);
  worker('B').says.ready();
  worker('B').says.values(1, valuesOf(5));
  expect(await b.answer()).toEqual(answerOf(5));
});

test('… and dies again: a failure, and no third iframe', async () => {
  const { b, clock, frames, frame, run, worker, runs } = dying();
  clock.advance(2600);
  frame().hello();
  const c = run({ id: 'script:c' }, 'C');
  worker('C').says.ready();
  worker('C').says.begins(1);
  clock.advance(3000);
  expect([await b.answer(), await c.answer()]).toEqual(['scripts: the sandbox has died twice', TOO_SLOW]);
  expect([frames.opened.length, runs.status, clock.waiting]).toEqual([2, 'not started', 0]);
});

test('blocked while it waits for its end: it does not begin again in the next iframe', async () => {
  const { b, clock, frames, runs } = dying();
  clock.advance(1100);
  runs.stop('script:b', 1);
  expect(await b.answer()).toBe('scripts: stopped');
  clock.advance(1500);
  expect(frames.opened).toHaveLength(1);
  expect(runs.status).toBe('not started');
});

test('the computer sleeps for an hour between "end" and "ended": the iframe lives', async () => {
  const { a, clock, frames, frame } = dying();
  clock.advance(700);
  // One timer of 100 ms comes an hour late.
  const now = clock.now.bind(clock);
  clock.now = () => now() + 3_600_000;
  clock.advance(200);
  frame().confirm(1);
  expect([await a.answer(), frames.opened.length]).toEqual([TOO_SLOW, 1]);
});

test('garbage from the iframe: nothing changes', async () => {
  const { frame, frames, run, runs, errors } = runsSetup();
  const { answer } = run();
  const garbage = [
    null,
    undefined,
    5,
    'hello',
    [],
    {},
    { is: 'ready' },
    { is: 'ended' },
    { is: 'ended', worker: 7 },
    { is: 'unreadable', worker: 7 },
  ];
  for (const each of garbage) {
    frame().say(each);
  }
  expect(runs.status).toBe('starting');
  frame().hello();
  for (const each of garbage) {
    frame().say(each);
  }
  expect([runs.status, await answer(), frames.opened.length, errors()]).toEqual(['ready', NEVER, 1, []]);
  frame().say({ is: 'unreadable', worker: 1, problem: 'a text' });
  expect(await answer()).toMatchObject({ type: 'problem', line: null });
});

describe('the page has thrown the iframe out of the document', () => {
  const throwOut = (frame: FakeFrame) => frame.remove();

  test('the next run opens a new one, and the run in the old one begins again', async () => {
    const { frame, frames, run, worker } = runsSetup();
    const first = run();
    frame().hello();
    throwOut(frame());
    const second = run({ id: 'script:b' }, 'B');
    expect(frames.opened).toHaveLength(2);
    frame().hello();
    for (const code of ['A', 'B']) {
      worker(code).says.ready();
      worker(code).says.values(1, valuesOf(5));
    }
    expect([await first.answer(), await second.answer()]).toEqual([answerOf(5), answerOf(5)]);
  });

  test('before hello', () => {
    const { frame, frames, run } = runsSetup();
    run();
    throwOut(frame());
    run({ id: 'script:b' }, 'B');
    frame().hello();
    expect([frames.opened.length, frame().started.length]).toEqual([2, 2]);
  });

  test('a run in it is not too slow, it begins again', async () => {
    const { clock, frame, frames, run, worker } = runsSetup();
    const { answer } = run();
    frame().hello();
    worker().says.ready();
    worker().says.begins(1);
    throwOut(frame());
    clock.advance(1000);
    expect([await answer(), frames.opened.length]).toEqual([NEVER, 2]);
  });
});

test('destroyed out of `report`: no status after it, and nothing left', async () => {
  const { clock, frame, report, run, runs, statuses } = runsSetup();
  const { answer } = run();
  report.mockImplementation(() => runs.destroy());
  frame().unusable('worker');
  expect([await answer(), clock.waiting, statuses]).toEqual([NOT_AVAILABLE, 0, ['starting', 'unavailable']]);
});

test('a press out of `report`: the status stays that of the new try', () => {
  const { frame, frames, report, run, runs, statuses } = runsSetup();
  run();
  report.mockImplementation(() => void run({ pressed: true }));
  frame().unusable('worker');
  expect([frames.opened.length, runs.status, statuses]).toEqual([
    2,
    'starting',
    ['starting', 'unavailable', 'starting'],
  ]);
});

test('the iframe says hello again: its Workers have gone, and what ran in them begins again in a new one', async () => {
  const { clock, errors, frame, frames, run, runs, worker } = runsSetup();
  const { answer } = run();
  frame().hello();
  worker().says.ready();
  worker().says.begins(1);
  frame().hello();
  expect([frames.opened.map(({ there }) => there), runs.status]).toEqual([[false, true], 'starting']);
  frame().hello();
  worker().says.ready();
  worker().says.values(1, valuesOf(5));
  expect([await answer(), errors()]).toEqual([answerOf(5), []]);
  // With nothing to run there is no new one.
  frame().hello();
  expect([frames.opened.length, frame().there, runs.status, clock.waiting]).toEqual([2, false, 'not started', 0]);
});
