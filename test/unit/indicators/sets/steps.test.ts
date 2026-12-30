// What the list of the sets tells and asks before anything of a trader goes. How it looks is in test/browser/indicator-sets.spec.ts.
import { expect, test, vi } from 'vitest';
import type { Piece } from '../../../../src/indicators/sets/pieces.ts';
import type { PlannedRow } from '../../../../src/indicators/sets/plan.ts';
import { setSteps, type StepsHost } from '../../../../src/indicators/sets/steps.ts';
import type { SetItem, SetsNow } from '../../../../src/indicators/sets/types.ts';
import { translate } from '../../../../src/text.ts';

const planned = (title: string, more: Partial<PlannedRow> = {}): PlannedRow => ({
  title,
  hidden: false,
  changes: [],
  next: { id: title, key: title },
  ...more,
});
const set = (name: string, fixed = false): SetItem => ({ id: name, name, fixed, active: [{ id: 'ema' }] });
const [morning, noon, trend] = [set('Morning'), set('Noon'), set('Trend', true)];
type Button = Extract<Piece, { is: 'buttons' }>['buttons'][number];
type Row = Extract<Piece, { is: 'row' }>;
const settle = () => new Promise((resolve) => setImmediate(resolve));

function dialog(now: Partial<SetsNow> = {}) {
  const on = {
    now: {
      available: [morning, noon, trend],
      defaultId: null,
      loading: false,
      saving: false,
      problem: null,
      canSave: true,
      ...now,
    } as SetsNow,
    rowsNow: [planned('SMA 20')] as readonly PlannedRow[],
    rows: [planned('EMA 12'), planned('RSI 14', { hidden: true })] as readonly PlannedRow[],
    typed: '',
    focus: undefined as string | undefined,
  };
  /** Each write waits here until the test answers it. */
  const answers: { done(item?: SetItem): void; fails(why: string): void }[] = [];
  const write = () =>
    vi.fn<(...given: any[]) => Promise<any>>(
      () => new Promise((done, reject) => void answers.push({ done, fails: (why) => reject(new Error(why)) })),
    );
  const host = {
    ...{
      use: vi.fn<StepsHost['use']>(() => null),
      save: write(),
      rename: write(),
      replace: write(),
      remove: write(),
      setDefault: write(),
    },
    text: (text, values) => translate(undefined, text, values),
    nameOf: ({ name }) => name,
    now: () => on.now,
    rowsOf: () => on.rows,
    rowsNow: () => on.rowsNow,
    reload: vi.fn<() => void>(),
    refresh: (focus) => void (on.focus = focus),
    valueOf: () => on.typed,
    say: vi.fn<(text: string) => void>(),
    missed: vi.fn<(reason: string) => void>(),
    reportError: vi.fn<(cause: unknown) => void>(),
    close: vi.fn<() => void>(),
  } satisfies StepsHost;
  const steps = setSteps(host);
  const pieces = () => steps.scene().pieces;
  const buttons = (): Button[] => pieces().flatMap((piece) => (piece.is === 'buttons' ? piece.buttons : []));
  const rows = (): Row[] => pieces().flatMap((piece) => (piece.is === 'row' ? [piece] : []));
  const named = (label: string) =>
    [...buttons(), ...rows(), ...rows().flatMap(({ more }) => more ?? [])].find((each) => each.label === label);
  return {
    ...{ on, host, steps, answers, buttons, rows },
    title: () => steps.scene().title,
    /** Everything that stands there, without the buttons and the rows. */
    said: () =>
      pieces().flatMap((piece) =>
        piece.is === 'lines'
          ? piece.lines
          : (piece.is === 'text' || piece.is === 'heading') && piece.text
            ? [piece.text]
            : [],
      ),
    labels: () => [...rows(), ...buttons()].map(({ label }) => label),
    offOf: (label: string) => named(label)!.off,
    problem: () =>
      pieces()
        .flatMap((piece) =>
          piece.is === 'field' ? [piece.problem] : piece.is === 'text' && piece.live ? [piece.text] : [],
        )
        .join(''),
    back: () => steps.scene().back!(),
    async press(...labels: string[]) {
      for (const label of labels) {
        expect([label, named(label) !== undefined]).toEqual([label, true]);
        named(label)!.run();
        await settle();
      }
    },
  };
}

test('the list: those of the trader, then those of the broker, each with what is in it', () => {
  const { said, rows, title } = dialog({ defaultId: 'Noon' });
  expect(title()).toBe('Indicator sets');
  expect(said()).toEqual(['Replaces the indicators on this chart', 'Mine', 'From broker']);
  expect(rows().map(({ label, note, mark }) => [label, note, mark])).toEqual([
    ['Save current indicators', undefined, undefined],
    ['Morning', 'EMA 12 · RSI 14 (hidden)', undefined],
    ['Noon', 'EMA 12 · RSI 14 (hidden)', 'For new charts'],
    ['Trend', 'EMA 12 · RSI 14 (hidden)', undefined],
  ]);
});

test('the list without a set, while it loads, and when it could not be loaded', async () => {
  const none = dialog({ available: [] });
  expect([none.said(), none.labels()]).toEqual([['There is no set yet'], ['Save current indicators']]);
  const loading = dialog({ available: [], loading: true, canSave: false, defaultId: 'mine' });
  expect([loading.said(), loading.labels()]).toEqual([['Loading'], []]);
  // Nobody knows what there is, so it says neither that there is none nor that the one for new charts is gone.
  const failed = dialog({ available: [], problem: 'The server did not answer', canSave: false, defaultId: 'mine' });
  expect([failed.said(), failed.labels()]).toEqual([['The server did not answer'], ['Retry']]);
  await failed.press('Retry');
  expect(failed.host.reload).toHaveBeenCalledTimes(1);
  // Those of the broker alone need no heading, and nobody can change anything where nothing can be saved.
  const broker = dialog({ available: [trend], canSave: false });
  expect([broker.said(), broker.rows().map(({ label, more }) => [label, more])]).toEqual([
    ['Replaces the indicators on this chart'],
    [['Trend', undefined]],
  ]);
});

test('the set for new charts is gone: the list says it, and "Clear" chooses none', async () => {
  const { host, said, press, answers, on } = dialog({ defaultId: 'gone' });
  expect(said()).toContain('The set for new charts is gone');
  await press('Clear');
  expect(host.setDefault).toHaveBeenCalledExactlyOnceWith(null);
  on.now = { ...on.now, defaultId: null };
  answers[0]!.done();
  await settle();
  expect([said().includes('The set for new charts is gone'), on.focus]).toEqual([false, 'save']);
  expect(dialog({ defaultId: 'Trend' }).said()).not.toContain('The set for new charts is gone');
});

test('from an empty chart nothing can be saved, and it says why', async () => {
  const { on, press, offOf } = dialog();
  on.rowsNow = [];
  expect(offOf('Save current indicators')).toBe('There is no indicator on this chart');
  await press('More for Morning');
  expect([offOf('Update from chart'), offOf('Rename')]).toEqual(['There is no indicator on this chart', undefined]);
});

test('saving: what is on the chart, a name, one write for two presses, and then the new one in the list', async () => {
  const { on, host, press, said, title, answers, offOf, labels } = dialog();
  on.rowsNow = [planned('SMA 20'), planned('MACD', { hidden: true })];
  await press('Save current indicators');
  expect([title(), said(), on.focus, offOf('Save')]).toEqual([
    'Save current indicators',
    ['SMA 20', 'MACD (hidden)'],
    'name',
    undefined,
  ]);
  on.typed = 'Evening';
  await press('Save', 'Saving');
  expect(host.save).toHaveBeenCalledExactlyOnceWith('Evening');
  expect([labels(), offOf('Saving')]).toEqual([['Cancel', 'Saving'], '']);
  answers[0]!.done(set('Evening'));
  await settle();
  expect([title(), on.focus, host.say.mock.calls]).toEqual(['Indicator sets', 'Evening', [['Evening is saved']]]);
});

test('a name that is refused stands below the field, and the next try takes it away', async () => {
  const { press, problem, answers, title, on, host } = dialog();
  await press('More for Morning', 'Rename');
  expect([title(), on.focus]).toEqual(['Rename', 'name']);
  on.typed = 'Noon';
  await press('Save');
  answers[0]!.fails('There is a set with this name');
  await settle();
  expect([title(), problem(), on.focus]).toEqual(['Rename', 'There is a set with this name', 'name']);
  on.typed = 'Evening';
  await press('Save');
  expect(problem()).toBe('');
  expect(host.rename.mock.calls).toEqual([
    [morning, 'Noon'],
    [morning, 'Evening'],
  ]);
  expect(host.missed).not.toHaveBeenCalled();
});

test('someone who has gone on meanwhile stays where they are when the answer comes', async () => {
  const { press, back, answers, title, host } = dialog();
  await press('Save current indicators', 'Save');
  back();
  await press('More for Noon');
  answers[0]!.done(set('Evening'));
  await settle();
  expect([title(), host.say.mock.calls]).toEqual(['Noon', []]);
  // The same again, and the first answer does not close the second step.
  back();
  await press('Save current indicators', 'Save');
  expect(host.save).toHaveBeenCalledTimes(2);
});

test('before a deletion: what goes, that the charts stay, and that new charts no longer begin with it', async () => {
  const { press, said, title, steps, host, answers, on, labels } = dialog({ defaultId: 'Morning' });
  await press('More for Morning', 'Delete');
  expect([title(), steps.scene().asks, on.focus]).toEqual(['Delete Morning?', true, 'cancel']);
  expect(said()).toEqual([
    'EMA 12',
    'RSI 14 (hidden)',
    'The indicators on your charts stay',
    'New charts no longer begin with this set',
  ]);
  expect(labels()).toEqual(['Cancel', 'Delete']);
  await press('Delete', 'Saving');
  expect(host.remove).toHaveBeenCalledExactlyOnceWith(morning);
  // The list of the page is without it before the answer has come.
  on.now = { ...on.now, available: [noon, trend], defaultId: null };
  steps.scene();
  answers[0]!.done();
  await settle();
  expect([title(), on.focus, host.say.mock.calls]).toEqual(['Indicator sets', 'Noon', [['Morning is deleted']]]);

  const last = dialog({ available: [morning, noon] });
  await last.press('More for Noon', 'Delete');
  expect(last.said()).not.toContain('New charts no longer begin with this set');
  await last.press('Delete');
  last.answers[0]!.done();
  await settle();
  expect(last.on.focus).toBe('Morning');
});

test('"Cancel" and "Back" delete, replace and save nothing', async () => {
  for (const [way, to] of [
    [['More for Morning', 'Delete'], 'remove'],
    [['More for Morning', 'Update from chart'], 'replace'],
    [['More for Morning', 'Rename'], 'rename'],
  ] as const) {
    const { press, back, title, host, on } = dialog();
    await press(...way, 'Cancel');
    expect([title(), on.focus]).toEqual(['Morning', to]);
    back();
    expect([title(), on.focus]).toEqual(['Indicator sets', 'more Morning']);
    for (const write of [host.remove, host.replace, host.rename]) expect(write).not.toHaveBeenCalled();
  }
  const { press, title, host, on } = dialog();
  await press('Save current indicators', 'Cancel');
  expect([title(), on.focus, host.save.mock.calls]).toEqual(['Indicator sets', 'save', []]);
});

test('before a set is taken anew from the chart: what goes and what comes', async () => {
  const { press, steps, said, title, host } = dialog();
  await press('More for Morning', 'Update from chart');
  expect([title(), steps.scene().asks, said()]).toEqual([
    'Update Morning?',
    true,
    ['Goes', 'EMA 12', 'RSI 14 (hidden)', 'Comes', 'SMA 20'],
  ]);
  await press('Update');
  expect(host.replace).toHaveBeenCalledExactlyOnceWith(morning);
});

test('a set of the broker can only be the one for new charts, or no more', async () => {
  const { press, labels, host, on, answers, title } = dialog();
  await press('More for Trend');
  expect(labels()).toEqual(['Use for new charts']);
  await press('Use for new charts');
  on.now = { ...on.now, defaultId: 'Trend' };
  answers[0]!.done();
  await settle();
  expect([title(), on.focus]).toEqual(['Indicator sets', 'Trend']);
  await press('More for Trend', 'Not for new charts any more');
  expect(host.setDefault.mock.calls).toEqual([[trend], [null]]);
});

test('a set that fits comes at once, and the list closes', async () => {
  const { press, host } = dialog();
  await press('Noon');
  expect([host.use.mock.calls, host.close.mock.calls.length]).toEqual([[[noon]], 1]);
});

test('one that is not as it was saved: it says what is different and what would come, and takes only a yes', async () => {
  const { press, host, on, title, steps, said, labels, back, offOf } = dialog();
  const reload = vi.fn<() => void>();
  on.rows = [
    planned('EMA 14', { changes: ['Length 7 → 14', 'its version has changed'] }),
    planned('MACD', { hidden: true }),
    planned('Flow', { changes: ['loading'], next: null, reload }),
  ];
  const apply = vi.fn<() => void>();
  host.use.mockReturnValue({ reasons: ['EMA 14: Length 7 → 14'], active: [], apply });
  await press('Morning');
  expect([title(), steps.scene().asks, host.close.mock.calls.length]).toEqual(['Morning', true, 0]);
  expect(said()).toEqual([
    'Not everything is as it was saved',
    'EMA 14: Length 7 → 14, its version has changed',
    'Flow: loading',
    'Then on this chart',
    'EMA 14',
    'MACD (hidden)',
  ]);
  expect([labels(), offOf('Use available')]).toEqual([['Cancel', 'Retry', 'Use available'], undefined]);
  await press('Retry');
  expect([reload.mock.calls.length, apply.mock.calls.length]).toEqual([1, 0]);
  back();
  expect([title(), on.focus, apply.mock.calls.length]).toEqual(['Indicator sets', 'Morning', 0]);
  await press('Morning', 'Use available');
  expect([apply.mock.calls.length, host.close.mock.calls.length]).toEqual([1, 1]);
});

test('one of which nothing can be used has no yes, and one that fits again meanwhile says so', async () => {
  const { press, host, on, said, offOf, labels } = dialog();
  on.rows = [planned('RSI', { changes: ['Not for your account'], next: null })];
  host.use.mockReturnValue({ reasons: ['RSI: Not for your account'], active: [], apply: null });
  await press('Morning');
  expect([said(), offOf('Use available')]).toEqual([
    ['Not everything is as it was saved', 'RSI: Not for your account'],
    '',
  ]);
  on.rows = [planned('RSI 14')];
  host.use.mockReturnValue(null);
  expect([said(), labels(), offOf('Use')]).toEqual([
    ['Everything is as it was saved', 'Then on this chart', 'RSI 14'],
    ['Cancel', 'Use'],
    undefined,
  ]);
  await press('Use');
  expect(host.close).toHaveBeenCalledTimes(1);
});

test('a chart that has changed meanwhile: nothing happens, the trader reads it, and the page hears why', async () => {
  const { press, host, problem } = dialog();
  host.use.mockImplementation(() => {
    throw new Error('gone');
  });
  await press('Morning');
  expect([problem(), host.reportError.mock.calls, host.close.mock.calls]).toEqual([
    'Something has changed meanwhile. Try again',
    [[new Error('gone')]],
    [],
  ]);
});

test('a set that somebody else deletes while its step is open: the list is there again', async () => {
  const { press, on, title } = dialog();
  await press('More for Morning');
  on.now = { ...on.now, available: [noon] };
  expect(title()).toBe('Indicator sets');
  // Also when it is there again, as after an undo on the other device.
  on.now = { ...on.now, available: [morning, noon] };
  expect(title()).toBe('Indicator sets');
});

test('a list that is opened again begins at its start, without the problem of before', async () => {
  const { press, steps, problem, title, host, answers } = dialog();
  host.use.mockImplementation(() => {
    throw new Error('gone');
  });
  await press('Morning');
  steps.reset();
  expect(problem()).toBe('');
  await press('More for Morning', 'Use for new charts');
  steps.reset();
  expect(title()).toBe('Indicator sets');
  answers[0]!.fails('Not now');
  await settle();
  expect([problem(), host.missed.mock.calls]).toEqual(['Not now', [['Not now']]]);
});
