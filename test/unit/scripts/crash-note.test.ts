import { expect, test, vi } from 'vitest';
import { CrashNote } from '../../../src/scripts/crash-note.ts';

/** A place in memory that outlives its pages, as sessionStorage does. */
class Place {
  readonly read = vi.fn(() => this.note);
  readonly write = vi.fn((note: string | null) => {
    this.note = note;
  });

  constructor(public note: string | null = null) {}
}

const noReport = (error: unknown) => {
  throw error;
};
const pageWith = (place: Place) => new CrashNote(place, noReport);

test('a first run writes its version, its end takes it away', () => {
  const place = new Place();
  const page = pageWith(place);
  expect(page.has('v3')).toBe(false);
  const ends = page.begins('v3', 1000);
  expect(place.note).toBe('["v3"]');
  ends(true);
  expect(place.note).toBe(null);
  // An end that comes twice is no news.
  ends(true);
  expect(place.write).toHaveBeenCalledTimes(2);
  expect(place.read).toHaveBeenCalledTimes(1);
});

test('50 prices write nothing, twice the bars writes once', () => {
  const place = new Place();
  const page = pageWith(place);
  page.begins('v3', 1000)(true);
  place.write.mockClear();
  for (let price = 0; price < 50; price++) {
    page.begins('v3', 1000)(true);
  }
  for (let bars = 1001; bars < 2000; bars++) {
    page.begins('v3', bars)(true);
  }
  // A second row with fewer bars.
  page.begins('v3', 300)(true);
  page.begins('v3', 1999)(true);
  expect(place.write).not.toHaveBeenCalled();
  const ends = page.begins('v3', 2000);
  expect(place.write.mock.calls).toEqual([['["v3"]']]);
  ends(true);
  // Another version has not run yet.
  page.begins('v4', 1000);
  expect(place.note).toBe('["v4"]');
});

test('a run that may never have started is no first run: the next one is written, also beside one that goes on', () => {
  const place = new Place();
  const page = pageWith(place);
  page.begins('v3', 1000)(false);
  expect(place.note).toBe(null);
  const [stays, aborted] = [1000, 1000].map((bars) => page.begins('v3', bars));
  aborted!(false);
  expect(place.note).toBe('["v3"]');
  stays!(true);
  expect(place.note).toBe(null);
  // It has run over 1,000 bars, and a later end without a run takes nothing of that away.
  page.begins('v3', 2000)(false);
  place.write.mockClear();
  page.begins('v3', 1999)(true);
  expect(place.write).not.toHaveBeenCalled();
  page.begins('v3', 2000);
  expect(place.note).toBe('["v3"]');
});

test('two at once: both stand there, one ends: the other one stays', () => {
  const place = new Place();
  const page = pageWith(place);
  const [first, second] = ['v3', 'w1'].map((versionId) => page.begins(versionId, 1000));
  expect(place.note).toBe('["v3","w1"]');
  first!(true);
  expect(place.note).toBe('["w1"]');
  second!(true);
  expect(place.note).toBe(null);
});

test('two rows with one version: it stands there until both have ended', () => {
  const place = new Place();
  const page = pageWith(place);
  const [first, second] = [1000, 1000].map((bars) => page.begins('v3', bars));
  expect(place.write).toHaveBeenCalledTimes(1);
  first!(true);
  expect(place.note).toBe('["v3"]');
  second!(true);
  expect(place.note).toBe(null);
});

test('two rows with one version: the one with more bars counts, whichever ends first', () => {
  const place = new Place();
  const page = pageWith(place);
  const [few, many] = [1000, 4000].map((bars) => page.begins('v3', bars));
  many!(true);
  few!(true);
  place.write.mockClear();
  page.begins('v3', 7999)(true);
  expect(place.write).not.toHaveBeenCalled();
});

test('the page ends in the middle of a run: the next page has it, asks, and asks again after another reload', () => {
  const place = new Place();
  const crashed = pageWith(place);
  crashed.begins('v3', 1000);
  crashed.begins('w1', 1000);

  const next = pageWith(place);
  expect(['v3', 'w1', 'x1'].map((versionId) => next.has(versionId))).toEqual([true, true, false]);
  // Another script runs beside the question.
  next.begins('x1', 1000)(true);
  next.leave();

  const last = pageWith(place);
  expect(last.has('v3')).toBe(true);
  last.forget('v3');
  expect([last.has('v3'), last.has('w1')]).toEqual([false, true]);
  last.begins('v3', 1000)(true);
  expect(pageWith(place).has('v3')).toBe(false);
  expect(pageWith(place).has('w1')).toBe(true);
});

test('it ends the page again after the press: the next page asks again', () => {
  const place = new Place('["v3"]');
  const page = pageWith(place);
  page.forget('v3');
  expect(place.note).toBe(null);
  page.begins('v3', 1000);
  expect(pageWith(place).has('v3')).toBe(true);
});

test('a run before the first question loses nothing of the page before', () => {
  const place = new Place('["v3"]');
  pageWith(place).begins('w1', 1000);
  expect(place.note).toBe('["v3","w1"]');
});

test('leave() in the middle of a run: the next page asks nothing', () => {
  const place = new Place();
  const page = pageWith(place);
  const ends = page.begins('v3', 1000);
  page.leave();
  expect(pageWith(place).has('v3')).toBe(false);
  // The browser keeps the page and brings it back: what ends now stands there no more.
  ends(true);
  expect(place.write).toHaveBeenCalledTimes(2);
});

test('leave() keeps what the page before has left', () => {
  const place = new Place('["v3"]');
  const page = pageWith(place);
  page.begins('w1', 1000);
  page.leave();
  expect(place.note).toBe('["v3"]');
});

const thrower = () => {
  throw new Error('denied');
};
const broken: [title: string, place: Place, note: string | null, reason: string][] = [
  ['read throws', Object.assign(new Place(), { read: thrower }), null, 'denied'],
  ['write throws', Object.assign(new Place(), { write: thrower }), null, 'denied'],
  ['"{"', new Place('{'), '{', 'JSON'],
  ['"5"', new Place('5'), '5', 'no list of versions'],
  ['"null"', new Place('null'), 'null', 'no list of versions'],
  ['"[5]"', new Place('[5]'), '[5]', 'no list of versions'],
];
for (const [title, place, note, reason] of broken) {
  test(`${title}: works on without a note, one report`, () => {
    const report = vi.fn();
    const page = new CrashNote(place, report);
    for (const versionId of ['v3', 'w1']) {
      expect(page.has(versionId)).toBe(false);
      page.begins(versionId, 1000)(true);
      page.forget(versionId);
    }
    page.leave();
    expect(place.note).toBe(note);
    expect(report).toHaveBeenCalledTimes(1);
    const [error] = report.mock.calls[0]!;
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toMatch(/^"crashNote" failed: /);
    expect(error.message).toContain(reason);
  });
}

test('without a place, and with one that has no note: nothing is asked and nothing reported', () => {
  for (const place of [undefined, new Place(null), { read: () => undefined as never, write() {} }]) {
    const page = new CrashNote(place, noReport);
    expect(page.has('v3')).toBe(false);
    page.begins('v3', 1000)(true);
    page.leave();
  }
});

test('a place that comes later is read, and in another object for the same one what runs now is of no page before', () => {
  const place = new Place('["v3"]');
  const page = new CrashNote(undefined, noReport);
  expect(page.has('v3')).toBe(false);
  page.setPlace(place);
  expect(page.has('v3')).toBe(true);
  const ends = page.begins('w1', 1000);
  // As a component does it that writes the option anew each time. What runs now has ended no page.
  const same = { read: () => place.read(), write: (note: string | null) => place.write(note) };
  place.write.mockClear();
  page.setPlace(same);
  expect(place.write).not.toHaveBeenCalled();
  expect(page.has('w1')).toBe(false);
  ends(true);
  expect(place.note).toBe('["v3"]');
});

test('a new place after one that failed gets the note', () => {
  const report = vi.fn();
  const page = new CrashNote(new Place('{'), report);
  page.has('v3');
  const place = new Place('["v3"]');
  page.setPlace(place);
  expect(page.has('v3')).toBe(true);
  page.begins('w1', 1000);
  expect(place.note).toBe('["v3","w1"]');
  expect(report).toHaveBeenCalledTimes(1);
});

for (const [title, first] of [
  ['no place', undefined],
  ['a place that could not be read', new Place('{')],
  ['a place that could not be written', Object.assign(new Place(), { write: thrower })],
] as const) {
  test(`${title}, then another one in the middle of two first runs: both stand in it, and what the page before has left stays`, () => {
    const page = new CrashNote(first, () => {});
    const [ends] = ['v3', 'w1'].map((versionId) => page.begins(versionId, 1000));
    const place = new Place('["old"]');
    page.setPlace(place);
    expect(place.note).toBe('["old","v3","w1"]');
    ends!(true);
    expect(place.note).toBe('["old","w1"]');
    expect(['old', 'v3', 'w1'].map((versionId) => page.has(versionId))).toEqual([true, false, false]);
  });
}

test('another store in the middle of a run has it until the end of the run', () => {
  const page = pageWith(new Place());
  const ends = page.begins('v3', 1000);
  const place = new Place();
  page.setPlace(place);
  expect(place.note).toBe('["v3"]');
  ends(true);
  expect(place.note).toBe(null);
});

test('no place for a while: a run that has ended meanwhile does not stay in the one that comes back', () => {
  const place = new Place();
  const page = pageWith(place);
  const ends = page.begins('v3', 1000);
  page.setPlace(undefined);
  ends(true);
  page.setPlace(place);
  expect(place.note).toBe(null);
  expect(page.has('v3')).toBe(false);
});
