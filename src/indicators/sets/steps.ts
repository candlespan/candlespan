import { AGAIN, BIN, CHECK, DOTS, PENCIL, PLUS } from '../../controls/icons.ts';
import type { ModuleChart } from '../../module-types.ts';
import { reasonOf } from '../../reason-of.ts';
import type { Scene } from './dialog.ts';
import type { Piece } from './pieces.ts';
import type { PlannedRow } from './plan.ts';
import type { SetItem, SetsApi } from './types.ts';

/** What the steps of the dialog can ask and do. */
export interface StepsHost extends Pick<SetsApi, 'use' | 'save' | 'rename' | 'replace' | 'remove' | 'setDefault'> {
  readonly text: ModuleChart['text'];
  /** As a trader reads it. */
  nameOf(item: SetItem): string;
  now(): SetsApi['now'];
  rowsOf(item: SetItem): readonly PlannedRow[];
  /** What is on the chart. */
  rowsNow(): readonly PlannedRow[];
  reload(): void;
  /** To what stands there now, with the focus on `focus`. */
  refresh(focus?: string): void;
  valueOf(field: string): string;
  /** For a screen reader. */
  say(text: string): void;
  /** A write has failed whose step nobody sees any more. For the chart, if the dialog is closed. */
  missed(reason: string): void;
  /** For the page. */
  reportError(cause: unknown): void;
  close(): void;
}

type Step =
  | { readonly is: 'list' }
  | { readonly is: 'save' }
  | { readonly is: 'check' | 'more' | 'rename' | 'replace' | 'remove'; readonly id: string };

export interface Steps {
  scene(): Scene;
  /** The first one again. */
  reset(): void;
}

const LIST: Step = { is: 'list' };

/** The steps of the dialog. Each write waits for its answer, and what was typed stays until it is stored. */
export function setSteps(host: StepsHost): Steps {
  const { text, nameOf } = host;
  let step: Step = LIST;
  let problem = ''; // the last one that nobody has gone on from
  let isMissed = false; // it is of a step that somebody has left
  const writing = new Set<Step>(); // whose write has no answer yet

  const go = (next: Step, focus?: string) => {
    step = next;
    problem = '';
    host.refresh(focus);
  };
  const failed = (reason: string, from: Step) => {
    problem = reason;
    isMissed = step !== from;
    host.refresh(isMissed ? undefined : 'name');
    if (isMissed) {
      host.missed(reason);
    }
  };
  const find = (id: string) => host.now().available.find((item) => item.id === id);
  const titled = ({ title, hidden }: PlannedRow) => (hidden ? `${title} (${text('hidden')})` : title);
  const summary = (item: SetItem) => host.rowsOf(item).map(titled).join(' · ');
  const moreOf = (id: string) => `more ${id}`;

  /** Goes on once it is stored. A step that somebody has left meanwhile does not come back, but why it was not stored is said there too. */
  const write = (run: () => Promise<SetItem | void>, done: (item: SetItem | void) => void) => {
    const from = step;
    if (writing.has(from)) {
      return;
    }
    writing.add(from);
    problem = '';
    run().then(
      (item) => {
        writing.delete(from);
        if (step === from) {
          done(item);
        }
      },
      (cause: unknown) => {
        writing.delete(from);
        failed(reasonOf(cause), from);
      },
    );
  };
  /** The chart or the page can have changed since the list was drawn. */
  const attempt = (run: () => void) => {
    try {
      run();
    } catch (cause) {
      host.reportError(cause);
      failed(text('Something has changed meanwhile. Try again'), step);
    }
  };

  const use = (item: SetItem) =>
    attempt(() => {
      if (host.use(item)) {
        go({ is: 'check', id: item.id });
      } else {
        host.close();
      }
    });

  const list = (): Scene => {
    const { available, defaultId, loading, problem: missing, canSave } = host.now();
    const isGone = defaultId !== null && !loading && !missing && !find(defaultId);
    const own = available.filter(({ fixed }) => !fixed);
    const ofPage = available.filter(({ fixed }) => fixed);
    const rowOf = (item: SetItem): Piece => ({
      is: 'row',
      key: item.id,
      label: nameOf(item),
      note: summary(item),
      run: () => use(item),
      ...(item.id === defaultId && { mark: text('For new charts') }),
      ...(canSave && {
        more: {
          key: moreOf(item.id),
          label: text('More for {name}', { name: nameOf(item) }),
          icon: DOTS,
          run: () => go({ is: 'more', id: item.id }),
        },
      }),
    });
    const isEmpty = !host.rowsNow().length;
    const pieces: Piece[] = [
      ...(missing
        ? [
            { is: 'text', text: missing } as const,
            { is: 'buttons', buttons: [{ key: 'again', label: text('Retry'), run: () => host.reload() }] } as const,
          ]
        : []),
      ...(isGone
        ? [
            { is: 'text', text: text('The set for new charts is gone') } as const,
            {
              is: 'buttons',
              buttons: [
                {
                  key: 'clear',
                  label: text('Clear'),
                  run: () =>
                    write(
                      () => host.setDefault(null),
                      () => go(LIST, 'save'),
                    ),
                },
              ],
            } as const,
          ]
        : []),
      // Also why something has not worked with a set that is gone.
      { is: 'text', text: problem, live: true },
      ...(canSave
        ? [
            {
              is: 'row',
              key: 'save',
              icon: PLUS,
              label: text('Save current indicators'),
              off: isEmpty ? text('There is no indicator on this chart') : undefined,
              run: () => go({ is: 'save' }, 'name'),
            } as const,
          ]
        : []),
      ...(loading ? [{ is: 'text', text: text('Loading'), muted: true } as const] : []),
      ...(available.length
        ? [{ is: 'text', text: text('Replaces the indicators on this chart'), muted: true } as const]
        : loading || missing
          ? []
          : [{ is: 'text', text: text('There is no set yet'), muted: true } as const]),
      ...(own.length ? [{ is: 'heading', text: text('Mine') } as const, ...own.map(rowOf)] : []),
      // Alone they need no heading.
      ...(ofPage.length && own.length ? [{ is: 'heading', text: text('From broker') } as const] : []),
      ...ofPage.map(rowOf),
    ];
    return { view: 'list', title: text('Indicator sets'), pieces };
  };

  /** A name, and the button that takes it. */
  const named = (
    view: string,
    title: string,
    start: string,
    back: () => void,
    more: readonly Piece[],
    take: (name: string) => void,
  ): Scene => {
    const saving = writing.has(step);
    const enter = () => take(host.valueOf('name'));
    return {
      view,
      title,
      back,
      pieces: [
        { is: 'field', key: 'name', label: text('Name'), start, problem: isMissed ? '' : problem, enter },
        ...more,
        { is: 'text', text: isMissed ? problem : '', live: true },
        {
          is: 'buttons',
          buttons: [
            { key: 'cancel', label: text('Cancel'), run: back },
            {
              key: 'take',
              label: saving ? text('Saving') : text('Save'),
              main: true,
              ...(saving && { off: '' }),
              run: enter,
            },
          ],
        },
      ],
    };
  };
  const stored = (item: SetItem | void) => {
    go(LIST, item?.id);
    if (item) {
      host.say(text('{name} is saved', { name: item.name }));
    }
  };
  const save = () =>
    named(
      'save',
      text('Save current indicators'),
      '',
      () => go(LIST, 'save'),
      [{ is: 'lines', name: text('Indicators'), lines: host.rowsNow().map(titled) }],
      (name) => write(() => host.save(name), stored),
    );
  const rename = (item: SetItem) =>
    named(
      `rename ${item.id}`,
      text('Rename'),
      item.name,
      () => go({ is: 'more', id: item.id }, 'rename'),
      [],
      (name) => write(() => host.rename(item, name), stored),
    );

  const more = (item: SetItem): Scene => {
    const { id } = item;
    const isEmpty = !host.rowsNow().length;
    const isDefault = host.now().defaultId === id;
    const choose = () =>
      write(
        () => host.setDefault(isDefault ? null : item),
        () => go(LIST, id),
      );
    const own: readonly Piece[] = [
      {
        is: 'row',
        key: 'rename',
        icon: PENCIL,
        box: 16,
        label: text('Rename'),
        run: () => go({ is: 'rename', id }, 'name'),
      },
      {
        is: 'row',
        key: 'replace',
        icon: AGAIN,
        box: 16,
        label: text('Update from chart'),
        off: isEmpty ? text('There is no indicator on this chart') : undefined,
        run: () => go({ is: 'replace', id }, 'cancel'),
      },
      {
        is: 'row',
        key: 'remove',
        icon: BIN,
        box: 16,
        label: text('Delete'),
        run: () => go({ is: 'remove', id }, 'cancel'),
      },
    ];
    return {
      view: `more ${id}`,
      title: nameOf(item),
      back: () => go(LIST, moreOf(id)),
      pieces: [
        { is: 'text', text: summary(item), muted: true },
        {
          is: 'row',
          key: 'default',
          icon: CHECK,
          box: 16,
          label: isDefault ? text('Not for new charts any more') : text('Use for new charts'),
          run: choose,
        },
        ...(item.fixed ? [] : own),
        { is: 'text', text: problem, live: true },
      ],
    };
  };

  /** A question before something of a set goes. */
  const asked = (
    item: SetItem,
    from: 'replace' | 'remove',
    { title, take, pieces, run }: { title: string; take: string; pieces: readonly Piece[]; run(): void },
  ): Scene => {
    const saving = writing.has(step);
    const back = () => go({ is: 'more', id: item.id }, from);
    return {
      view: `${from} ${item.id}`,
      title,
      back,
      asks: true,
      pieces: [
        ...pieces,
        { is: 'text', text: problem, live: true },
        {
          is: 'buttons',
          buttons: [
            { key: 'cancel', label: text('Cancel'), run: back },
            { key: 'take', label: saving ? text('Saving') : take, main: true, ...(saving && { off: '' }), run },
          ],
        },
      ],
    };
  };
  const lines = (name: string, rows: readonly PlannedRow[]): readonly Piece[] => [
    { is: 'heading', text: name },
    { is: 'lines', name, lines: rows.map(titled) },
  ];
  const replace = (item: SetItem) =>
    asked(item, 'replace', {
      title: text('Update {name}?', { name: item.name }),
      take: text('Update'),
      pieces: [...lines(text('Goes'), host.rowsOf(item)), ...lines(text('Comes'), host.rowsNow())],
      run: () => write(() => host.replace(item), stored),
    });
  const remove = (item: SetItem) => {
    const rest = host.now().available;
    const next = rest[rest.indexOf(item) + 1] ?? rest[rest.indexOf(item) - 1];
    const done = () => {
      go(LIST, next?.id);
      host.say(text('{name} is deleted', { name: item.name }));
    };
    return asked(item, 'remove', {
      title: text('Delete {name}?', { name: item.name }),
      take: text('Delete'),
      pieces: [
        { is: 'lines', name: text('Indicators'), lines: host.rowsOf(item).map(titled) },
        { is: 'text', text: text('The indicators on your charts stay'), muted: true },
        ...(host.now().defaultId === item.id
          ? [{ is: 'text', text: text('New charts no longer begin with this set') } as const]
          : []),
      ],
      run: () => write(() => host.remove(item), done),
    });
  };

  const check = (item: SetItem): Scene => {
    const back = () => go(LIST, item.id);
    const rows = host.rowsOf(item);
    const changed = rows.filter(({ changes }) => changes.length);
    const usable = rows.filter(({ next }) => next);
    const waiting = rows.flatMap(({ reload }) => reload ?? []);
    const run = () =>
      attempt(() => {
        host.use(item)?.apply?.();
        host.close();
      });
    return {
      view: `check ${item.id}`,
      title: nameOf(item),
      back,
      asks: true,
      pieces: [
        ...(changed.length
          ? [
              { is: 'text', text: text('Not everything is as it was saved') } as const,
              {
                is: 'lines',
                name: text('What is different'),
                lines: changed.map((row) => `${row.title}: ${row.changes.join(', ')}`),
              } as const,
            ]
          : [{ is: 'text', text: text('Everything is as it was saved') } as const]),
        ...(usable.length ? lines(text('Then on this chart'), usable) : []),
        { is: 'text', text: problem, live: true },
        {
          is: 'buttons',
          buttons: [
            { key: 'cancel', label: text('Cancel'), run: back },
            ...(waiting.length
              ? [{ key: 'again', label: text('Retry'), run: () => waiting.forEach((reload) => reload()) }]
              : []),
            {
              key: 'use',
              label: changed.length ? text('Use available') : text('Use'),
              main: true,
              ...(!usable.length && { off: '' }),
              run,
            },
          ],
        },
      ],
    };
  };
  const scenes = { check, more, rename, replace, remove };

  return {
    scene() {
      if (step.is === 'list') {
        return list();
      }
      if (step.is === 'save') {
        return save();
      }
      const item = find(step.id);
      if (item) {
        return scenes[step.is](item);
      }
      // Taken away meanwhile. If it was here, the end of the write says so.
      if (!writing.has(step)) {
        step = LIST;
      }
      return list();
    },
    reset() {
      // Another object, so that a write of the list before is missed too.
      step = { ...LIST };
      problem = '';
    },
  };
}
