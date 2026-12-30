import { expect, test } from 'vitest';
import { answerOf, barsOf, NEVER, runsSetup, valuesOf } from '../../helpers/scripts/runs-setup.ts';

test('nothing is opened before the first run, and nothing is started before hello', async () => {
  const { frames, frame, runs, run, statuses, worker } = runsSetup();
  expect([frames.opened.length, runs.status]).toEqual([0, 'not started']);
  const [first, second] = [run(), run({ id: 'script:b' }, 'B')];
  expect([frames.opened.length, frame().url, frame().started, runs.status]).toEqual([
    1,
    'https://broker.example/sandbox.html',
    [],
    'starting',
  ]);
  frame().hello();
  frame().hello();
  expect(frame().started.map(({ code }) => code)).toEqual(['A', 'B']);
  worker().says.ready();
  worker().says.values(1, valuesOf(5));
  expect([await first.answer(), await second.answer()]).toEqual([answerOf(5), NEVER]);
  expect(statuses).toEqual(['starting', 'ready']);
});

test('the code goes to the iframe as it is', () => {
  const { frame, run } = runsSetup();
  const code = '</script>\n\u2028${`}`}; import("x")';
  run({}, code);
  frame().hello();
  expect(frame().started[0]!.code).toBe(code);
});

test('two runs of one version: one Worker. Two versions: two, at the same time', () => {
  const { frame, run } = runsSetup();
  run();
  frame().hello();
  run({ inputs: { length: 3 } });
  expect(frame().started).toHaveLength(1);
  run({ version: 2 }, 'A2');
  expect(frame().started.map(({ code }) => code)).toEqual(['A', 'A2']);
  expect(frame().ended).toEqual([]);
});

test('the same version with another code, as two devices can make one: a Worker for each, and `stop` ends both', async () => {
  const { frame, run, runs, worker } = runsSetup();
  const old = run();
  frame().hello();
  const next = run({}, 'of another device');
  for (const code of ['A', 'of another device']) {
    worker(code).says.ready();
    worker(code).says.values(1, valuesOf(5));
  }
  expect([await old.answer(), await next.answer(), frame().ended]).toEqual([answerOf(5), answerOf(5), []]);
  runs.stop('script:a', 1);
  expect(frame().ended).toEqual([1, 2]);
});

test('a run whose row has gone before hello starts nothing', async () => {
  const { frame, run } = runsSetup();
  const { abort, answer } = run();
  abort.abort(new Error('gone'));
  frame().hello();
  expect(frame().started).toEqual([]);
  expect(await answer()).toBe('gone');
});

test('60 s without a run: ended. 10 s later the iframe is gone, status "not started". A run then starts all of it again', async () => {
  const { clock, frames, frame, run, runs, worker } = runsSetup();
  run();
  frame().hello();
  worker().says.ready();
  clock.advance(500);
  worker().says.values(1, valuesOf(5));
  clock.advance(50_000);
  run();
  clock.advance(100);
  worker().says.values(2, valuesOf(5));
  clock.advance(59_999);
  expect(frame().ended).toEqual([]);
  clock.advance(1);
  expect(frame().ended).toEqual([1]);
  frame().confirm(1);
  clock.advance(9999);
  expect([frame().there, runs.status]).toEqual([true, 'ready']);
  clock.advance(1);
  expect([frame().there, runs.status, clock.waiting]).toEqual([false, 'not started', 0]);

  const again = run();
  expect(frames.opened).toHaveLength(2);
  frame().hello();
  worker().says.ready();
  worker().says.values(1, valuesOf(5));
  expect(await again.answer()).toEqual(answerOf(5));
});

test('a run in the 10 s keeps the iframe', () => {
  const { clock, frames, frame, run, worker } = runsSetup();
  run();
  frame().hello();
  worker().says.ready();
  worker().says.values(1, valuesOf(5));
  clock.advance(60_000);
  frame().confirm(1);
  clock.advance(9000);
  run();
  worker().says.ready();
  worker().says.values(1, valuesOf(5));
  clock.advance(59_000);
  expect(frames.opened).toHaveLength(1);
  expect(frame().there).toBe(true);
});

test('stop: the runs of this version fail, also those before hello, and the other version goes on', async () => {
  const { frame, run, runs, worker } = runsSetup();
  const early = run();
  const other = run({ version: 2 }, 'A2');
  runs.stop('script:a', 1);
  expect(await early.answer()).toBe('scripts: stopped');
  frame().hello();
  const late = run();
  runs.stop('script:a', 1);
  runs.stop('script:a', 1);
  expect(await late.answer()).toBe('scripts: stopped');
  expect(frame().ended).toEqual([worker().worker]);
  worker('A2').says.ready();
  worker('A2').says.values(1, valuesOf(5));
  expect(await other.answer()).toEqual(answerOf(5));
});

test('destroy: every promise has ended, no timer, no iframe', async () => {
  const { clock, frames, frame, run, runs, statuses, worker } = runsSetup();
  const slow = run();
  frame().hello();
  worker().says.ready();
  worker().says.begins(1);
  // It waits for "ended".
  clock.advance(1000);
  const all = [slow, run({ bars: barsOf(2) }), run({ id: 'script:b' }, 'B')];
  runs.destroy();
  expect(await Promise.all(all.map(({ answer }) => answer()))).toEqual(all.map(() => 'scripts: stopped'));
  expect([clock.waiting, frames.opened.map(({ there }) => there), statuses]).toEqual([
    0,
    [false],
    ['starting', 'ready'],
  ]);
  expect(await run().answer()).toBe('scripts: used after destroy()');
  expect(frames.opened).toHaveLength(1);
});

test('destroy before hello leaves nothing either', async () => {
  const { clock, frame, run, runs } = runsSetup();
  const { answer } = run();
  runs.destroy();
  expect([await answer(), clock.waiting, frame().there]).toEqual(['scripts: stopped', 0, false]);
});
