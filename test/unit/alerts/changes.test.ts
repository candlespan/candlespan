import { expect, test } from 'vitest';
import { sameAlert } from '../../../src/alerts/changes.ts';
import { readAlert } from '../../../src/alerts/read.ts';
import { texts } from '../../../src/alerts/texts.ts';
import type { AlertRow } from '../../../src/alerts/types.ts';
import { changesWith, NEW, to } from '../../helpers/alert-changes.ts';
import { alertAt, settle } from '../../helpers/some-alerts.ts';

test('plain calls without an answer are enough: the list is read again, and nothing counts before it shows it', async () => {
  const { changes, requests, server, follow, prices, at } = await changesWith({ alerts: [alertAt(1)] });
  const made = follow(changes.add(NEW));
  await settle();
  expect(requests[0]!.change).toEqual({
    kind: 'create',
    requestId: expect.any(String),
    id: expect.any(String),
    value: NEW,
  });
  expect([made.is, prices(), changes.open.size]).toEqual(['open', [1], 1]);
  // The server gives it an id of its own.
  server.alerts = [alertAt(1), alertAt(103)];
  await requests[0]!.answer();
  expect([made.is, prices(), changes.open.size]).toEqual([at('at-103'), [1, 103], 0]);

  const moved = follow(changes.change(at('at-1'), to(2)));
  await settle();
  expect(requests[1]!.change).toMatchObject({
    kind: 'change',
    id: 'at-1',
    value: { ...to(2), text: '', paused: false },
    basedOn: undefined,
  });
  server.alerts = [alertAt(2, { id: 'at-1' }), alertAt(103)];
  await requests[1]!.answer();
  expect([moved.is, prices()]).toEqual([at('at-1'), [2, 103]]);

  const removed = follow(changes.remove(at('at-1')));
  await settle();
  server.alerts = [alertAt(103)];
  await requests[2]!.answer();
  expect([removed.is, prices(), server.reads]).toEqual(['done', [103], 4]);
});

test('the list in the answer counts at once', async () => {
  const { changes, requests, follow, prices, server, at } = await changesWith({
    alerts: [alertAt(1, { rev: 4 })],
    rev: 7,
  });
  const moved = follow(changes.change(at('at-1'), to(2)));
  await settle();
  expect(requests[0]!.change).toMatchObject({ basedOn: 4 });
  await requests[0]!.answer({ rev: 8, alerts: [alertAt(2, { id: 'at-1', rev: 5 })] });
  expect([moved.is, prices(), server.reads]).toEqual([at('at-1'), [2], 1]);
});

test('two writes without revisions whose answers overtake each other end with a list that has both', async () => {
  const { changes, requests, follow, prices, server, at } = await changesWith({ alerts: [alertAt(1), alertAt(5)] });
  const ends = [follow(changes.change(at('at-1'), to(2))), follow(changes.change(at('at-5'), to(6)))];
  await settle();
  server.alerts = [alertAt(2, { id: 'at-1' }), alertAt(6, { id: 'at-5' })];
  await requests[1]!.answer({ alerts: server.alerts });
  await requests[0]!.answer({ alerts: [alertAt(2, { id: 'at-1' }), alertAt(5)] });
  expect([prices(), server.reads]).toEqual([[2, 6], 2]);
  expect(ends.map(({ is }) => is)).toEqual([at('at-1'), at('at-5')]);
});

test('a refusal is the sentence of the server, and the list is read again', async () => {
  const { changes, requests, follow, server, at, errors } = await changesWith({ alerts: [alertAt(1, { rev: 4 })] });
  const moved = follow(changes.change(at('at-1'), to(2)));
  await settle();
  server.alerts = [alertAt(9, { id: 'at-1', rev: 5 })];
  await requests[0]!.answer({ refused: { text: 'Your phone has moved it' } });
  expect([moved.is, at('at-1').rule.price, changes.open.size, errors]).toEqual(['Your phone has moved it', 9, 0, []]);
});

test('of two devices with the same revision the later one is told, and nothing is written over', async () => {
  const { changes, follow, server, at, list, requests } = await changesWith({ alerts: [alertAt(1, { rev: 4 })] });
  const seen = at('at-1');
  server.alerts = [alertAt(9, { id: 'at-1', rev: 5 })];
  list.read();
  await settle();
  const moved = follow(changes.change(seen, to(2)));
  await settle();
  expect([moved.is, requests]).toEqual([texts.changed, []]);
  server.alerts = [alertAt(9, { id: 'at-1', rev: 6, fired: { time: 1, price: 9 } })];
  list.read();
  await settle();
  const late = [follow(changes.change(seen, to(2))), follow(changes.remove(seen))];
  await settle();
  expect(late.map(({ is }) => is)).toEqual([texts.fired, texts.fired]);
});

test('a lost answer is unknown until a list shows how it ended, and is never sent again', async () => {
  for (const isSaved of [true, false]) {
    const { changes, requests, follow, server, pass, errors, at } = await changesWith();
    const made = follow(changes.add(NEW));
    await settle();
    server.isDown = true;
    await requests[0]!.fail();
    await pass(29_000);
    expect([made.is, changes.open.size, requests.length]).toEqual(['open', 1, 1]);
    server.isDown = false;
    if (isSaved) {
      server.alerts = [alertAt(103)];
    }
    await pass(15_000);
    expect([made.is, changes.open.size, requests.length]).toEqual([isSaved ? at('at-103') : texts.unsure, 0, 1]);
    expect(errors[0]).toBe('"save" of the source failed, and its list shows whether it was saved: cut');
  }
});

test('a write without an answer is unknown after 30 seconds, and a late answer changes nothing', async () => {
  const { changes, requests, follow, pass, at, server, prices } = await changesWith({ alerts: [alertAt(1)] });
  const moved = follow(changes.change(at('at-1'), to(2)));
  await pass(29_999);
  expect(moved.is).toBe('open');
  await pass(1);
  expect([moved.is, requests[0]!.signal.aborted, server.reads]).toEqual([texts.notSaved, true, 2]);
  await requests[0]!.answer({ alerts: [alertAt(2, { id: 'at-1' })] });
  expect(prices()).toEqual([1]);
});

test('an answer that is no list is unknown too', async () => {
  const { changes, requests, follow, server, at, errors } = await changesWith();
  const made = follow(changes.add(NEW));
  await settle();
  server.alerts = [alertAt(103)];
  await requests[0]!.answer({ ok: true });
  expect([made.is, errors]).toEqual([at('at-103'), [expect.stringContaining('expected { alerts } with a list')]]);
});

test('an alert that is being written waits for that, and so does everything while the source is away', async () => {
  const { changes, requests, follow, server, at, list } = await changesWith({ alerts: [alertAt(1), alertAt(5)] });
  follow(changes.change(at('at-1'), to(2)));
  const second = follow(changes.remove(at('at-1')));
  await settle();
  expect([second.is, requests.length]).toEqual([texts.saving, 1]);
  server.isDown = true;
  list.read();
  await settle();
  const others = [follow(changes.remove(at('at-5'))), follow(changes.add(NEW))];
  await settle();
  expect([others.map(({ is }) => is), requests.length]).toEqual([[texts.unavailable, texts.unavailable], 1]);
});

test('without "save" nothing can be written', async () => {
  const { changes, follow } = await changesWith({ canSave: false });
  const made = follow(changes.add(NEW));
  await settle();
  expect(made.is).toBe(texts.readOnly);
});

test('undo takes back the last move or removal, but not after somebody else has changed it', async () => {
  const { changes, requests, server, at, prices, list, follow } = await changesWith({ alerts: [alertAt(1)] });
  const write = async (alerts: AlertRow[], begin: () => Promise<unknown>) => {
    follow(begin());
    await settle();
    server.alerts = alerts;
    await requests.at(-1)!.answer();
  };
  await write([alertAt(2, { id: 'at-1' })], () => changes.change(at('at-1'), to(2)));
  expect(changes.canUndo).toBe(true);
  await write([alertAt(1)], () => changes.undo());
  expect([prices(), requests.length, changes.canUndo]).toEqual([[1], 2, false]);

  await write([], () => changes.remove(at('at-1')));
  await write([alertAt(1, { id: 'again' })], () => changes.undo());
  expect(requests.at(-1)!.change).toMatchObject({ kind: 'create', value: to(1) });
  expect(requests.at(-1)!.change.id).not.toBe('at-1');

  await write([alertAt(2, { id: 'again' })], () => changes.change(at('again'), to(2)));
  server.alerts = [alertAt(3, { id: 'again' })];
  list.read();
  await settle();
  expect(changes.canUndo).toBe(false);
  await changes.undo();
  expect(requests).toHaveLength(5);
});

test('after the end every open write ends, and its answer changes nothing', async () => {
  const { changes, requests, follow, clock, list } = await changesWith();
  const made = follow(changes.add(NEW));
  await settle();
  list.end();
  changes.end();
  await requests[0]!.answer({ alerts: [alertAt(103)] });
  expect([made.is, requests[0]!.signal.aborted, clock.waiting, list.alerts]).toEqual([texts.otherList, true, 0, []]);
});

test('a write that was refused at the end in the same moment is never sent', async () => {
  const { changes, requests, follow, at } = await changesWith({ alerts: [alertAt(1)] });
  const removed = follow(changes.remove(at('at-1')));
  changes.end();
  await settle();
  expect([removed.is, requests]).toEqual([texts.otherList, []]);
});

test('what was saved is waited for while the list is behind, and after 30 seconds the trader is not asked to do it again', async () => {
  for (const isLate of [false, true]) {
    const { changes, requests, server, follow, pass, at } = await changesWith({ alerts: [alertAt(1)] });
    const [made, moved] = [follow(changes.add(NEW)), follow(changes.change(at('at-1'), to(2)))];
    await settle();
    for (const each of requests) {
      await each.answer();
    }
    for (const milliseconds of [1000, 2000, 4000]) {
      await pass(milliseconds);
    }
    expect([made.is, moved.is, changes.open.size]).toEqual(['open', 'open', 2]);
    if (!isLate) {
      server.alerts = [alertAt(2, { id: 'at-1' }), alertAt(103)];
    }
    for (const milliseconds of [8000, 15_000, 15_000]) {
      await pass(milliseconds);
    }
    expect([made.is, moved.is]).toEqual(isLate ? [texts.unshown, texts.unshown] : [at('at-103'), at('at-1')]);
  }
});

test('a change that was saved and then made another one, or removed, by somebody else', async () => {
  for (const [alerts, end] of [
    [[alertAt(3, { id: 'at-1' })], undefined],
    [[], texts.gone],
  ] as const) {
    const { changes, requests, server, follow, at } = await changesWith({ alerts: [alertAt(1)] });
    const moved = follow(changes.change(at('at-1'), to(2)));
    await settle();
    server.alerts = [...alerts];
    await requests[0]!.answer();
    expect(moved.is).toEqual(end ?? at('at-1'));
  }
});

test('a change that the phone has written over before its answer came cannot be undone', async () => {
  for (const [price, canUndo] of [
    [2, true],
    [3, false],
  ] as const) {
    const { changes, requests, server, follow, at } = await changesWith({ alerts: [alertAt(1, { rev: 1 })] });
    follow(changes.change(at('at-1'), to(2)));
    await settle();
    server.alerts = [alertAt(price, { id: 'at-1', rev: 3 })];
    await requests[0]!.answer();
    expect(changes.canUndo).toBe(canUndo);
    follow(changes.undo());
    await settle();
    expect(requests).toHaveLength(canUndo ? 2 : 1);
  }
});

test('a new alert at a step of the server is not taken for another one that is on its way', async () => {
  const { changes, requests, server, follow, pass, at } = await changesWith();
  const [one, two] = [follow(changes.add({ ...NEW, ...to(103.02) })), follow(changes.add({ ...NEW, ...to(104) }))];
  await settle();
  server.alerts = [alertAt(104)];
  for (const each of requests) {
    await each.answer();
  }
  expect([one.is, two.is]).toEqual(['open', at('at-104')]);
  server.alerts = [alertAt(104), alertAt(103)];
  await pass(1000);
  expect(one.is).toEqual(at('at-103'));
});

test('one that another device has made meanwhile is not taken for the new alert of a server with its own steps', async () => {
  const own = alertAt(103, { text: 'mine' });
  const value = { ...NEW, ...to(103.02), text: 'mine' };
  for (const other of [
    alertAt(150, { text: 'mine' }),
    alertAt(105, { text: 'mine' }),
    alertAt(101, { text: 'mine' }),
    alertAt(103.1, { text: 'mine', when: 'up' }),
    alertAt(103.1, { text: 'of the phone' }),
    alertAt(103.1, { text: 'mine', paused: true }),
    alertAt(103.1, { text: 'mine', channels: ['push'] }),
  ]) {
    const { changes, requests, server, follow, pass, at } = await changesWith();
    const made = follow(changes.add(value));
    await settle();
    server.alerts = [other];
    await requests[0]!.answer();
    expect([other, made.is]).toEqual([other, 'open']);
    server.alerts = [other, own];
    await pass(1000);
    expect([other, made.is]).toEqual([other, at('at-103')]);
  }
});

test('of several new alerts at the same price the one that says the same is it, also when the answer is lost', async () => {
  const [phone, moved, own] = [
    alertAt(103, { id: 'phone', text: 'phone' }),
    alertAt(103.01, { id: 'moved', text: 'mine' }),
    alertAt(103, { id: 'own', text: 'mine' }),
  ];
  for (const [alerts, isLost, id] of [
    [[phone, moved, own], false, 'own'],
    [[phone, moved, own], true, 'own'],
    [[phone, moved], false, 'moved'],
    // A server can have changed the text.
    [[phone], false, 'phone'],
    [[phone], true, 'phone'],
  ] as const) {
    const { changes, requests, server, follow } = await changesWith();
    const made = follow(changes.add({ ...NEW, text: 'mine' }));
    await settle();
    server.alerts = [...alerts];
    await (isLost ? requests[0]!.fail() : requests[0]!.answer());
    expect([alerts.length, isLost, made.is]).toMatchObject([alerts.length, isLost, { id }]);
  }
});

test('a new alert gets neither a paused one at the same price, which would never fire, nor one that tells the trader in another way', async () => {
  for (const other of [{ paused: true }, { channels: ['push'] }]) {
    for (const isLost of [false, true]) {
      const { changes, requests, server, follow } = await changesWith();
      const made = follow(changes.add({ ...NEW, channels: ['mail'] }));
      await settle();
      server.alerts = [alertAt(103, { id: 'phone', channels: ['mail'], ...other })];
      await (isLost ? requests[0]!.fail() : requests[0]!.answer());
      expect([other, made.is]).toEqual([other, isLost ? texts.unsure : 'open']);
    }
  }
});

test('of two new alerts at one price the one that was lost does not get the other one', async () => {
  const { changes, requests, server, follow, at, pass } = await changesWith();
  const [entry, stop] = ['entry', 'stop'].map((text) => follow(changes.add({ ...NEW, text })));
  await settle();
  server.alerts = [alertAt(103, { text: 'stop' })];
  await requests[0]!.fail();
  await requests[1]!.answer();
  await pass(60_000);
  expect(entry!.is).toBeTypeOf('string');
  expect(stop!.is).toEqual(at('at-103'));
});

test('a new alert of another symbol that says the same does not keep one from its own', async () => {
  for (const [price, text] of [
    [103, 'cut'],
    [103.01, 'mine'],
  ] as const) {
    const { changes, requests, server, follow, at } = await changesWith();
    const made = follow(changes.add({ ...NEW, text: 'mine' }));
    void follow(changes.add({ ...NEW, ...to(price), text, symbolId: 'MSFT' }));
    await settle();
    server.alerts = [alertAt(price, { text })];
    await requests[0]!.answer();
    expect(made.is).toEqual(at(`at-${price}`));
  }
});

test('of two new alerts near the price that was sent the nearest one is it', async () => {
  const { changes, requests, server, follow, at } = await changesWith();
  const made = follow(changes.add({ ...NEW, ...to(103.02) }));
  await settle();
  server.alerts = [alertAt(103.5), alertAt(103), alertAt(102.5)];
  await requests[0]!.answer();
  expect(made.is).toEqual(at('at-103'));
});

test('a new alert of a server with its own steps can be one percent away, or one step of the symbol', async () => {
  for (const [price, moved, tickSize, isFound] of [
    [100, 101, 0.01, true],
    [100, 101.01, 0.01, false],
    [-100, -99, 0.01, true],
    [0.05, 0.06, 0.01, true],
    [0.06, 0.07, 0.01, true],
    [0.05, 0.07, 0.01, false],
    [0, 0.01, 0.01, true],
    [0, 0.01, undefined, false],
  ] as const) {
    const { changes, requests, server, follow, at } = await changesWith();
    const made = follow(changes.add({ ...NEW, ...to(price), tickSize }));
    await settle();
    server.alerts = [alertAt(moved)];
    await requests[0]!.answer();
    expect([price, moved, made.is]).toEqual([price, moved, isFound ? at(`at-${moved}`) : 'open']);
  }
});

test('an undo that was refused can be tried again, but not one that could make a second alert', async () => {
  for (const isLost of [false, true]) {
    const { changes, requests, server, follow, at } = await changesWith({ alerts: [alertAt(1)] });
    follow(changes.remove(at('at-1')));
    await settle();
    server.alerts = [];
    await requests[0]!.answer();
    const undone = follow(changes.undo());
    await settle();
    if (isLost) {
      await requests[1]!.fail();
    } else {
      await requests[1]!.answer({ refused: { text: 'Busy. Try it again' } });
    }
    expect([undone.is, changes.canUndo]).toEqual(isLost ? [texts.unsure, false] : ['Busy. Try it again', true]);
  }
});

const minute = (time: number) => ({ time, interval: '1m', open: 1 }) as const;

test('two alerts are the same only if they say the same', () => {
  const at = (more: object = {}) =>
    readAlert({ ...alertAt(1, { rev: 4, text: 'a', channels: ['push', 'mail'] }), ...more });
  expect([sameAlert(at(), at()), sameAlert(at(), at({ channels: ['mail', 'push'] }))]).toEqual([true, true]);
  const others = [
    { id: 'b' },
    { rev: 5 },
    { text: 'b' },
    { paused: true },
    { channels: ['push'] },
    { channels: ['push', 'fax'] },
    { fired: { time: 1, price: 1 } },
    { rule: { kind: 'price', price: 2, when: 'reaches' } },
    { rule: { kind: 'price', price: 1, when: 'up' } },
  ];
  for (const other of others) {
    expect([other, sameAlert(at(), at(other)), sameAlert(at(other), at())]).toEqual([other, false, false]);
  }
});

test('a write whose answer is lost is done only if the list says all of it', async () => {
  for (const wanted of [
    { text: 'Sell' },
    { paused: true },
    { channels: ['push'] },
    { rule: { ...to(1).rule, when: 'up' } },
  ] as const) {
    for (const isSaved of [true, false]) {
      const { changes, requests, follow, server, at } = await changesWith({ alerts: [alertAt(1)] });
      const moved = follow(changes.change(at('at-1'), wanted));
      await settle();
      expect(requests[0]!.change).toMatchObject({ value: wanted });
      if (isSaved) {
        server.alerts = [{ ...alertAt(1), ...wanted }];
      }
      await requests[0]!.fail();
      expect([wanted, moved.is]).toEqual([wanted, isSaved ? at('at-1') : texts.notSaved]);
    }
  }
});

test('the bar of a price goes along, so a confirmed price is not compared with the old bar', async () => {
  const { changes, requests, follow, server, at } = await changesWith({
    alerts: [alertAt(1, { rev: 4, bar: minute(1) }), alertAt(5, { rev: 4 })],
  });
  // Nothing is another one, so nothing is sent.
  expect(await changes.change(at('at-1'), to(1))).toBe(at('at-1'));
  expect(await changes.change(at('at-5'), to(5))).toBe(at('at-5'));
  expect(requests).toEqual([]);
  const confirmed = follow(changes.change(at('at-1'), { bar: minute(9) }));
  const moved = follow(changes.change(at('at-5'), to(6)));
  await settle();
  expect(requests.map(({ change }) => ('value' in change ? change.value : null))).toStrictEqual([
    { ...to(1), text: '', paused: false, channels: [], bar: minute(9) },
    { ...to(6), text: '', paused: false, channels: [] },
  ]);
  // The same words, but of before: nothing shows yet that it was done.
  await requests[0]!.answer();
  expect(confirmed.is).toBe('open');
  server.alerts = [alertAt(1, { rev: 5, bar: minute(9) }), alertAt(6, { id: 'at-5', rev: 5 })];
  await requests[1]!.answer();
  expect([confirmed.is, moved.is]).toEqual([at('at-1'), at('at-5')]);
  // Whoever has no bar of then can confirm too.
  follow(changes.change(at('at-5'), { bar: minute(9) }));
  await settle();
  expect(requests).toHaveLength(3);
});

test('a price is confirmed also on a bar of the same time that a split or another interval has made another one', async () => {
  const bar = minute(1);
  for (const [now, isSent] of [
    [{ ...bar }, false],
    [{ ...bar, open: 0.5 }, true],
    [{ ...bar, interval: '1h' }, true],
  ] as const) {
    const { changes, requests, follow, at } = await changesWith({ alerts: [alertAt(1, { rev: 4, bar })] });
    follow(changes.change(at('at-1'), { ...to(1), bar: now }));
    await settle();
    expect([now, requests.map(({ change }) => change)]).toMatchObject([
      now,
      isSent ? [{ kind: 'change', value: { ...to(1), bar: now } }] : [],
    ]);
  }
});

test('one that fires while it is changed was moved only if it has fired at the new price', async () => {
  for (const [wanted, fired, isDone] of [
    [to(2), 2, true],
    [to(2), 1, false],
    [{ paused: true }, 1, true],
  ] as const) {
    const { changes, requests, follow, server, at } = await changesWith({ alerts: [alertAt(1)] });
    const moved = follow(changes.change(at('at-1'), { ...wanted, text: 'new' }));
    await settle();
    server.alerts = [alertAt(fired, { id: 'at-1', fired: { time: 1, price: fired } })];
    await requests[0]!.fail();
    expect([wanted, moved.is]).toEqual([wanted, isDone ? at('at-1') : texts.fired]);
    // What has fired cannot be brought back by an undo.
    expect(changes.canUndo).toBe(false);
  }
});

test('a new alert whose answer is lost is not taken for one that was there, of another symbol, or at another price', async () => {
  for (const [before, after] of [
    [[alertAt(103)], [alertAt(103)]],
    [[], [alertAt(103, { symbolId: 'MSFT' })]],
    [[], [alertAt(104)]],
    [[], [alertAt(103, { when: 'up' })]],
  ] as const) {
    const { changes, requests, follow, server } = await changesWith({ alerts: [...before] });
    const made = follow(changes.add(NEW));
    await settle();
    server.alerts = [...after];
    await requests[0]!.fail();
    expect(made.is).toBe(texts.unsure);
  }
});

test('a new alert at a step of the server is found also while others are changed and removed', async () => {
  const { changes, requests, follow, server, at } = await changesWith({ alerts: [alertAt(1), alertAt(5)] });
  const others = [follow(changes.remove(at('at-1'))), follow(changes.change(at('at-5'), to(103)))];
  const made = follow(changes.add({ ...NEW, ...to(103.02) }));
  await settle();
  server.alerts = [alertAt(1), alertAt(5), alertAt(103)];
  await requests[2]!.answer();
  expect([made.is, others.map(({ is }) => is)]).toEqual([at('at-103'), ['open', 'open']]);
});

test('why it was not done is said of the alert that was meant', async () => {
  const { changes, requests, follow, server, at } = await changesWith({ alerts: [alertAt(5), alertAt(1)] });
  const moved = follow(changes.change(at('at-1'), to(2)));
  await settle();
  server.alerts = [alertAt(5, { fired: { time: 1, price: 5 } }), alertAt(1)];
  await requests[0]!.fail();
  expect(moved.is).toBe(texts.notSaved);
});

test('a removal that the list does not show yet is no other answer when somebody has changed the alert', async () => {
  const { changes, requests, follow, server, at, pass } = await changesWith({ alerts: [alertAt(1)] });
  const removed = follow(changes.remove(at('at-1')));
  await settle();
  server.alerts = [alertAt(1, { text: 'from the phone' })];
  await requests[0]!.answer();
  expect(removed.is).toBe('open');
  server.alerts = [];
  await pass(1000);
  expect(removed.is).toBe('done');
});
