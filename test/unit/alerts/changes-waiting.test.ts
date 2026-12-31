// What was saved while the list is behind, and how a write, an undo and the chart end.
import { expect, test } from 'vitest';
import { texts } from '../../../src/alerts/texts.ts';
import { changesWith, NEW, to } from '../../helpers/alert-changes.ts';
import { alertAt, settle } from '../../helpers/some-alerts.ts';

test('a list that is behind is asked for less and less often, for 30 seconds, and once for all that waits', async () => {
  const { changes, requests, follow, server, at, pass, clock } = await changesWith({
    alerts: [alertAt(5), alertAt(1)],
  });
  await pass(50_000);
  const [made, moved] = [follow(changes.add(NEW)), follow(changes.change(at('at-1'), to(2)))];
  await settle();
  for (const each of requests) {
    await each.answer();
  }
  const from = server.reads;
  const reads: number[] = [];
  for (let second = 1; second <= 30; second++) {
    const before = server.reads;
    if (second === 30) {
      expect([made.is, moved.is]).toEqual(['open', 'open']);
    }
    await pass(1000);
    if (server.reads > before) {
      reads.push(second);
    }
  }
  expect([reads, server.reads - from]).toEqual([[1, 3, 7, 15, 30], 5]);
  expect([made.is, moved.is, clock.waiting]).toEqual([texts.unshown, texts.unshown, 0]);
});

test('the chart hears of each step of a write, and nothing is left after it', async () => {
  const { changes, requests, follow, server, at, isKnown, clock, holdLists } = await changesWith({
    alerts: [alertAt(1)],
  });
  const step = () => expect(isKnown()).toBe(true);
  follow(changes.change(at('at-1'), to(2)));
  await settle();
  expect(changes.open.size).toBe(1);
  step();
  await requests[0]!.answer({ alerts: [alertAt(2, { id: 'at-1' })] });
  expect([changes.open.size, changes.canUndo, clock.waiting]).toEqual([0, true, 0]);
  step();
  follow(changes.undo());
  await settle();
  step();
  // Refused: it is over at once, before the newer list has come.
  const go = holdLists();
  await requests[1]!.answer({ refused: { text: 'Busy' } });
  expect([changes.open.size, changes.canUndo]).toEqual([0, true]);
  step();
  await go();
  server.alerts = [];
  follow(changes.remove(at('at-1')));
  await settle();
  await requests[2]!.answer();
  expect([changes.open.size, changes.canUndo, clock.waiting]).toEqual([0, true, 0]);
  step();
});

test('an answer after 30 seconds is not even asked about', async () => {
  const { changes, requests, follow, pass, at, server, errors } = await changesWith({ alerts: [alertAt(1)] });
  follow(changes.change(at('at-1'), to(2)));
  await pass(30_000);
  expect(errors).toEqual([
    '"save" of the source failed, and its list shows whether it was saved: no answer within 30 seconds',
  ]);
  for (const act of [() => requests[0]!.answer(), () => requests[0]!.fail()]) {
    await act();
  }
  expect([server.reads, errors.length]).toEqual([2, 1]);
});

test('after 30 seconds the signal stops the request, and the list says how the write ended', async () => {
  const { changes, requests, follow, pass, at, server, holdLists } = await changesWith({ alerts: [alertAt(1)] });
  const moved = follow(changes.change(at('at-1'), to(2)));
  await settle();
  // As `fetch` does it, long before a list can answer.
  requests[0]!.signal.addEventListener('abort', () => void requests[0]!.fail());
  server.alerts = [alertAt(2, { id: 'at-1' })];
  const go = holdLists();
  await pass(30_000);
  expect([moved.is, changes.open.size]).toEqual(['open', 1]);
  await go();
  expect([moved.is, changes.open.size]).toEqual([at('at-1'), 0]);
});

test('a refusal without words is a mistake of the server, and how it ended is asked for', async () => {
  for (const refused of [{}, null, { text: '' }, 'no']) {
    const { changes, requests, follow, server, at, errors } = await changesWith();
    const made = follow(changes.add(NEW));
    await settle();
    server.alerts = [alertAt(103)];
    await requests[0]!.answer({ refused });
    expect([made.is, errors]).toEqual([at('at-103'), [expect.stringContaining('"refused" must be { text }')]]);
  }
});

test('a list that was asked for before a write has ended does not take the write back', async () => {
  const { changes, requests, follow, list, prices, server, at, holdLists } = await changesWith({
    alerts: [alertAt(1)],
  });
  const moved = follow(changes.change(at('at-1'), to(2)));
  await settle();
  const goOld = holdLists();
  list.read();
  await settle();
  server.alerts = [alertAt(2, { id: 'at-1' })];
  await requests[0]!.answer({ alerts: server.alerts });
  expect([moved.is, prices()]).toEqual([at('at-1'), [2]]);
  const goNew = holdLists();
  await goOld();
  expect(prices()).toEqual([2]);
  await goNew();
  expect(prices()).toEqual([2]);
});

test('a list of before says nothing about a write whose answer is lost', async () => {
  const { changes, requests, follow, server, list, at, holdLists } = await changesWith({ alerts: [alertAt(1)] });
  const moved = follow(changes.change(at('at-1'), to(2)));
  await settle();
  const go = holdLists();
  list.read();
  await settle();
  server.alerts = [alertAt(2, { id: 'at-1' })];
  await requests[0]!.fail();
  expect(moved.is).toBe('open');
  // The old list comes, and then the one that was asked for after the write.
  await go();
  expect(moved.is).toEqual(at('at-1'));
  expect(at('at-1').rule.price).toBe(2);
});

test('who writes too late, or an alert that is gone or has fired, reads why, and nothing is sent', async () => {
  const { changes, requests, follow, list, server, at } = await changesWith({
    alerts: [alertAt(1), alertAt(5, { fired: { time: 1, price: 5 } })],
  });
  const seen = at('at-1');
  const fired = follow(changes.change(at('at-5'), to(6)));
  server.alerts = [];
  list.read();
  await settle();
  const gone = follow(changes.change(seen, to(2)));
  await settle();
  changes.end();
  const late = follow(changes.add(NEW));
  await settle();
  expect([fired.is, gone.is, late.is, requests]).toEqual([texts.fired, texts.gone, texts.otherList, []]);
});

test('an undo is offered only while it can be done', async () => {
  const { changes, requests, follow, server, list, at, pass } = await changesWith({ alerts: [alertAt(1), alertAt(5)] });
  follow(changes.change(at('at-1'), to(2)));
  await settle();
  server.alerts = [alertAt(2, { id: 'at-1' }), alertAt(5)];
  await requests[0]!.answer();
  expect(changes.canUndo).toBe(true);
  server.isDown = true;
  list.read();
  await settle();
  expect(changes.canUndo).toBe(false);
  server.isDown = false;
  await pass(15_000);
  expect(changes.canUndo).toBe(true);
  const undone = follow(changes.undo());
  await settle();
  expect([requests[1]!.change, changes.canUndo]).toMatchObject([{ kind: 'change', id: 'at-1', value: to(1) }, false]);
  server.alerts = [alertAt(1), alertAt(5)];
  await requests[1]!.answer();
  expect(undone.is).toBe('done');
});

test('a removal that was undone, saved and never shown is not undone a second time', async () => {
  const { changes, requests, follow, server, at, pass } = await changesWith({ alerts: [alertAt(1)] });
  follow(changes.remove(at('at-1')));
  await settle();
  server.alerts = [];
  await requests[0]!.answer();
  const undone = follow(changes.undo());
  await settle();
  await requests[1]!.answer();
  for (const milliseconds of [1000, 2000, 4000, 8000, 15_000]) {
    await pass(milliseconds);
  }
  expect([undone.is, changes.canUndo]).toEqual([texts.unshown, false]);
});

test('the end leaves nothing open, also of what is saved and not shown yet', async () => {
  const { changes, requests, follow, clock, list } = await changesWith();
  const made = [follow(changes.add(NEW)), follow(changes.add({ ...NEW, ...to(5) }))];
  await settle();
  await requests[0]!.answer();
  expect(clock.waiting).toBe(2);
  changes.end();
  changes.end();
  list.end();
  await settle();
  expect([made.map(({ is }) => is), changes.open.size, clock.waiting]).toEqual([
    [texts.otherList, texts.otherList],
    0,
    0,
  ]);
});
