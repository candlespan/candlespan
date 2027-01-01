// A browser gives a page some millions of characters. When they are used up, the last change of the trader is worth more than what a row
// remembers of its requests.
import { expect, test } from 'vitest';
import { LayoutBook } from '../../../src/layouts/book.ts';
import type { SavedChart } from '../../../src/module-apis.ts';
import { browserHere, device, heightOf, layoutServer, pageOf, settled, volume } from '../../helpers/layouts-here.ts';

const LONG = 1000;
const NOW = 5;
/** A layout of some thousand characters. */
const large = (name: string, mark: string) => ({ version: 1, name, charts: {}, page: mark.repeat(LONG) });
const rowsIn = (browser: ReturnType<typeof browserHere>) =>
  Object.fromEntries([...browser.all].map(([name, text]) => [name, JSON.parse(text)]));
/** Characters in all, by the thousand. */
const sizeOf = (browser: ReturnType<typeof browserHere>) =>
  Math.round([...browser.all].reduce((sum, [name, text]) => sum + name.length + text.length, 0) / LONG);

/** A row that the server has, and changes of it whose answers were lost, named by one letter each. */
function sentIn(book: LayoutBook, id: string, letters: string, rev: number | null = 1) {
  if (rev !== null) {
    book.take({ id, rev, value: large(id, '-'), at: 1 }, null);
  }
  for (const letter of letters) {
    book.put(id, large(id, letter));
    book.sending(book.row(id)!);
  }
}
const marks = (texts: readonly { page: string }[] = []) => texts.map(({ page }) => page[0]).join('');
/** Value, base, sent and those before it, one letter for each. */
const partsOf = (browser: ReturnType<typeof browserHere>, id: string) => {
  const { value, base, sent, sentBefore } = rowsIn(browser)[`row/${id}`];
  return [value, base, sent].map((each) => (each ? each.page[0] : '')).concat(marks(sentBefore));
};

test('with a server that is away the last change is there after a reload, also when the browser is nearly full', async () => {
  const server = layoutServer();
  const browser = browserHere();
  let see = (_: boolean) => {};
  const page = { watch: (seen: typeof see) => ((see = seen), () => {}), whenFree: (run: () => void) => run() };
  const { store, chart, after } = device(server, { ...browser, tab: () => ({ ...browser.tab(), page }) });
  await after(1000);
  const main = chart('main');
  // Each is a little longer than the one before.
  const change = (i: number) =>
    main.set({ layout: { volume: { height: i }, notes: { text: `${i}`.repeat(LONG + i) } } } as never);
  change(1);
  await after(2000);
  server.on.loses = 'request';
  // What is on the screen, what the server has, what was sent, and not one more.
  browser.on.room = 3.8 * LONG;
  for (let i = 2; i < 8; i++) {
    change(i);
    // The page is hidden, and sends what it has without waiting for an answer.
    see(false);
    await after(1000);
    expect([i, store.state.onlyOnThisPage]).toEqual([i, false]);
    expect(heightOf(pageOf(browser.tab()).chart('main'))).toBe(i);
  }
});

test('the older ones that were sent go first, the largest part of all layouts, and no more than what is needed', () => {
  const browser = browserHere();
  const book = new LayoutBook(browser.tab().all, () => 1);
  sentIn(book, 'a', 'bcd');
  sentIn(book, 'b', 'efgh');
  book.take({ id: 'c', rev: 1, value: large('c', '-'), at: 1 }, null);
  expect([partsOf(browser, 'a'), partsOf(browser, 'b')]).toEqual([
    ['d', '-', 'd', 'bc'],
    ['h', '-', 'h', 'efg'],
  ]);
  browser.on.room = (sizeOf(browser) + 0.5) * LONG;
  book.put('c', large('c', 'x'));
  expect([partsOf(browser, 'a'), partsOf(browser, 'b'), partsOf(browser, 'c')]).toEqual([
    ['d', '-', 'd', 'bc'],
    ['h', '-', 'h', ''],
    ['x', '-', '', ''],
  ]);
  expect(book.isLost).toBe(false);
  // Then those of the other one, and at last the ones that were sent last. The changes and what they were made from stay.
  book.sending(book.row('c')!);
  book.take({ id: 'd', rev: 1, value: large('d', '-'), at: 1 }, null);
  expect(partsOf(browser, 'a')).toEqual(['d', '-', 'd', 'bc']);
  book.put('d', large('d', 'y'));
  expect(partsOf(browser, 'a')).toEqual(['d', '-', 'd', '']);
  book.put('e', large('e', 'z'));
  book.put('f', large('f', 'z'));
  book.put('g', large('g', 'z'));
  expect(['a', 'b', 'c'].map((id) => partsOf(browser, id).slice(0, 2).join(''))).toEqual(['d-', 'h-', 'x-']);
  expect(['a', 'b', 'c'].map((id) => partsOf(browser, id)[2]).filter(Boolean)).toHaveLength(1);
  expect([book.isLost, book.unsent.length]).toEqual([false, 7]);
  // More than all that is a change does not fit. It waits in the page, and says so.
  book.put('h', large('h', 'z'));
  book.put('i', large('i', 'z'));
  expect([book.isLost, book.row('i')!.value, browser.all.has('row/i')]).toEqual([true, large('i', 'z'), false]);
});

test('where nothing can be stored the page forgets nothing of what was sent', () => {
  const browser = browserHere();
  browser.on.isFull = true;
  const book = new LayoutBook(browser.tab().all, () => 1);
  sentIn(book, 'a', 'bcd');
  expect(marks(book.row('a')!.sentBefore as never)).toBe('bc');
});

test('a layout that the server never had keeps the first state that was sent: all after it is a change', () => {
  const browser = browserHere();
  const book = new LayoutBook(browser.tab().all, () => 1);
  sentIn(book, 'a', 'bcd', null);
  expect(partsOf(browser, 'a')).toEqual(['d', '', 'd', 'bc']);
  browser.on.room = 2.5 * LONG;
  const longer = { ...large('a', 'e'), page: 'e'.repeat(1.2 * LONG) };
  book.put('a', longer);
  expect(partsOf(browser, 'a')).toEqual(['e', '', 'b', '']);
  // The first request has arrived, and another device has given it a name.
  book.take({ id: 'a', rev: 2, value: large('New', 'b'), at: 2 }, null);
  expect(book.row('a')!.value).toEqual({ ...longer, name: 'New' });
});

test('a row for which only the request says that there is something to send keeps it', () => {
  const browser = browserHere();
  const book = new LayoutBook(browser.tab().all, () => 1);
  // Changed and changed back, and removed before the server had it.
  sentIn(book, 'a', 'b-');
  sentIn(book, 'b', 'c', null);
  book.put('b', null);
  // What the person has set, on a device that the server has never answered.
  const person = { version: 1, settings: { notes: { text: 'n'.repeat(LONG) } } };
  book.put('person', person);
  book.sending(book.row('person')!);
  browser.on.room = 0;
  book.put('c', large('c', 'x'));
  const rows = rowsIn(browser);
  expect(['a', 'b', 'person'].map((id) => 'sent' in rows[`row/${id}`])).toEqual([true, true, true]);
  expect([rows['row/a'].sentBefore, book.isLost]).toEqual([undefined, true]);
});

test('an earlier version does not take the room of the change', () => {
  const browser = browserHere();
  let now = 1;
  const book = new LayoutBook(browser.tab().all, () => now);
  book.put('a', large('a', 'b'));
  now += 5 * 3_600_000;
  browser.on.room = 2.5 * LONG;
  book.put('a', { ...large('a', 'c'), page: 'c'.repeat(1.6 * LONG) });
  expect(rowsIn(browser)['row/a'].value.page[0]).toBe('c');
  expect([[...browser.all.keys()], book.isLost, book.earlier('a').length]).toEqual([['row/a'], true, 1]);
  // Of two that wait the change is tried first too.
  browser.on.isFull = true;
  book.put('b', large('b', 'd'));
  browser.on.isFull = false;
  browser.on.room = 3.2 * LONG;
  book.put('b', large('b', 'e'));
  expect([...browser.all.keys()]).toEqual(['row/a', 'row/b']);
});

test('what a full browser has forgotten of a request does not matter to its answer', async () => {
  const server = layoutServer();
  const browser = browserHere();
  const page = device(server, browser);
  await page.after(1000);
  const main = page.chart('main');
  main.set(volume(1));
  await page.after(2000);
  const id = page.store.state.open!;
  browser.on.room = 0;
  let answer = () => {};
  server.on.wait = () => new Promise<void>((resolve) => (answer = resolve));
  main.set(volume(2));
  await page.after(1000);
  main.set(volume(3));
  server.on.wait = () => Promise.resolve();
  answer();
  await settled();
  await page.after(3000);
  const { value } = server.rows.get(id)! as { value: any };
  expect([value.charts.main.settings.volume.height, page.store.state.saving, page.errors]).toEqual([3, 'saved', []]);
});

test('what the server has got is not overwritten after a reload by an older change, when the later one found no room', async () => {
  // `isNew`: the server has never answered before the browser is full.
  for (const isNew of [false, true]) {
    const server = layoutServer();
    const browser = browserHere();
    const page = device(server, browser, server.storage, NOW);
    await page.store.ready();
    const main = page.chart('main');
    const change = (height: number, length: number) =>
      main.set({ layout: { volume: { height }, notes: { text: 'n'.repeat(length) } } } as never);
    change(1, 10);
    if (!isNew) {
      await page.store.flush();
    }
    change(2, 10);
    browser.on.room = 0;
    change(3, 5 * LONG);
    expect(page.store.state.onlyOnThisPage).toBe(true);
    expect(await page.store.flush()).toBe(0);
    const id = page.store.state.open!;
    // The old one stays for a page without a connection, but not as a change.
    expect(rowsIn(browser)[`row/${id}`]).toEqual({
      value: expect.anything(),
      ...(isNew ? { on: NOW } : { at: NOW, rev: 1 }),
    });
    expect([heightOf(main), page.store.state.onlyOnThisPage]).toEqual([3, false]);
    // The later one is still what the page goes on from.
    page.store.rename(id, 'Mine');
    expect(await page.store.flush()).toBe(0);
    expect(server.rows.get(id)!.value).toMatchObject({
      name: 'Mine',
      charts: { main: { settings: { volume: { height: 3 } } } },
    });
    page.store.destroy();

    browser.on.room = Infinity;
    const next = device(server, browser);
    await next.store.ready();
    const again = next.chart('main');
    expect(await next.store.flush()).toBe(0);
    expect([isNew, heightOf(again), next.store.state.layouts.length]).toEqual([isNew, 3, 1]);
    expect(server.rows.get(id)!.value).toMatchObject({ charts: { main: { settings: { volume: { height: 3 } } } } });
  }
});

test('an older change that no later one has reached the server with stays in a full browser', () => {
  const browser = browserHere();
  const book = new LayoutBook(browser.tab().all, () => NOW);
  sentIn(book, 'a', 'b');
  const old = browser.all.get('row/a');
  const person = { version: 1, settings: { notes: { text: 'n' } } };
  book.put('person', person);
  browser.on.room = 0;
  book.put('a', { ...large('a', 'c'), page: 'c'.repeat(5 * LONG) });
  expect(rowsIn(browser)['row/a'].value).toEqual(JSON.parse(old!).value);
  expect(partsOf(browser, 'a').slice(0, 2)).toEqual(['b', '-']);
  // Of the person it stays too, but not as a change.
  book.take(
    { id: 'person', rev: 1, value: { version: 1, settings: { notes: { text: 'n'.repeat(LONG) } } }, at: 1 },
    book.row('person'),
  );
  expect(rowsIn(browser)['row/person']).toEqual({ value: person, on: NOW });
});

test('the same for what belongs to the person, once the server has had it', () => {
  const browser = browserHere();
  const book = new LayoutBook(browser.tab().all, () => 1);
  const person = (mark: string, length = 1) => ({ version: 1, settings: { notes: { text: mark.repeat(length) } } });
  book.take({ id: 'person', rev: 1, value: person('a'), at: 1 }, null);
  book.put('person', person('b'));
  browser.on.room = 0;
  book.put('person', person('c', LONG));
  const asked = book.sending(book.row('person')!);
  book.take({ id: 'person', rev: 2, value: person('c', LONG), at: 1 }, asked);
  expect(rowsIn(browser)['row/person']).toEqual({ value: person('b'), at: 1, rev: 1 });
  expect(book.row('person')).toMatchObject({ value: person('c', LONG), rev: 2 });
  const next = new LayoutBook(browser.tab().all, () => 1);
  next.takeAll([{ id: 'person', rev: 2, value: person('c', LONG), at: 1 }], next.rows);
  expect([next.row('person')!.value, next.unsent]).toEqual([person('c', LONG), []]);
});

test('a drawing that was deleted in a full browser before the first answer of the server stays deleted after a reload', async () => {
  const drawn = (...keys: string[]) => ({ person: { drawings: { all: keys.map((key) => ({ key })) } } }) as SavedChart;
  // `isAsked`: the first state was on its way already.
  for (const isAsked of [false, true]) {
    const server = layoutServer();
    // The chart had them before there were layouts.
    const browser = browserHere(() => ({ saved: drawn('a', 'b'), last: null }));
    const page = device(server, browser, server.storage, NOW);
    await page.store.ready();
    const main = page.chart('main');
    main.set(volume(0.4));
    if (isAsked) {
      server.on.loses = 'request';
      await page.store.flush();
      server.on.loses = null;
    }
    browser.on.room = 0;
    main.set({ person: { ...drawn('b').person, notes: { text: 'n'.repeat(5 * LONG) } } } as never);
    expect(await page.store.flush()).toBe(0);
    page.store.destroy();
    browser.on.room = Infinity;
    const next = device(server, browser);
    await next.store.ready();
    const again = next.chart('main');
    expect(await next.store.flush()).toBe(0);
    expect(again.own.saved.person).toMatchObject(drawn('b').person!);
    expect(server.rows.get('person')!.value).toMatchObject({ settings: { drawings: { all: [{ key: 'b' }] } } });
  }
});

test('when the server has lost its data and no tab is open any more, the old rows of a full browser are still there', async () => {
  const server = layoutServer();
  const browser = browserHere();
  const page = device(server, browser, server.storage, NOW);
  await page.store.ready();
  const main = page.chart('main');
  const drawings = { all: [{ key: 'b' }] };
  main.set({ ...volume(0.4), person: { drawings } } as never);
  browser.on.room = 0;
  const notes = { text: 'n'.repeat(5 * LONG) };
  main.set({ layout: { notes }, person: { notes } } as never);
  expect(await page.store.flush()).toBe(0);
  page.store.destroy();
  server.rows.clear();
  browser.on.room = Infinity;
  const next = device(server, browser);
  await next.store.ready();
  const again = next.chart('main');
  expect(await next.store.flush()).toBe(0);
  expect(again.own.saved).toEqual({ ...volume(0.4), person: { drawings } });
  expect(server.rows.size).toBe(2);
});

test('without a connection a full browser opens the layout of the last change, and keeps its earlier versions', async () => {
  const browser = browserHere();
  const server = layoutServer();
  const page = device(server, browser, server.storage, NOW);
  await page.store.ready();
  const main = page.chart('main');
  main.set(volume(0.4));
  const id = page.store.state.open!;
  browser.on.room = 0;
  main.set({ layout: { notes: { text: 'n'.repeat(5 * LONG) } } } as never);
  expect(await page.store.flush()).toBe(0);
  const { all } = browser.tab();
  const book = new LayoutBook(all, () => NOW);
  expect([book.row(id), book.unsent]).toMatchObject([{ at: NOW, rev: 0 }, []]);
  browser.on.room = Infinity;
  book.put(id, { version: 1, name: 'Mine', charts: {} });
  expect([book.earlier(id), book.unsent]).toMatchObject([[], [{ id, rev: 0 }]]);
  // A tab of an older version knows only this form, and would take the change for nothing.
  expect(rowsIn(browser)[`row/${id}`]).toMatchObject({ at: NOW, rev: 0, base: expect.anything() });
  // Another page reads it as it was written.
  expect(new LayoutBook(all, () => NOW).row(id)).toEqual(book.row(id));
});
