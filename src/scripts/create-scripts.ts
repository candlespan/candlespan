import type { Clock } from '../clock.ts';
import type { LaterIndicator } from '../indicators/later.ts';
import type { PartsInChart } from '../indicators/source.ts';
import type { Owner } from '../module-types.ts';
import { pageErrors } from '../page-errors.ts';
import { because } from '../tell-page.ts';
import { isShownText } from '../text.ts';
import type { PageOfScripts } from './browser-page.ts';
import { CrashNote } from './crash-note.ts';
import type { OpenFrame } from './frame.ts';
import { Library } from './library.ts';
import { checkedOptions, type Settings } from './options.ts';
import { Runs, type RunsAround } from './runs.ts';
import { runningText } from './running-text.ts';
import { onceEach, studyOf, type StudyOptions } from './study.ts';
import { BLOCKED, texts, TOO_MUCH_HISTORY } from './texts.ts';
import { ScriptWriting } from './writing.ts';
import type { Tabs } from './tabs.ts';
import type { Program, Runner, ScriptId, Scripts, ScriptsOptions, ScriptsState, StoredScript } from './types.ts';

export interface OutsideOfScripts {
  /** Unix milliseconds. */
  readonly time: () => number;
  readonly clock: Clock;
  readonly page: PageOfScripts;
  readonly openFrame: OpenFrame;
  readonly channel: RunsAround['channel'];
  /** For each `scripts()` another one: after a sign out the next one takes over the texts of the one before. */
  readonly openTab: () => Tabs;
}

type Runnable = StoredScript & { readonly program: Program };

/** The newest version of a script that a chart can have. */
interface Given {
  readonly script: Runnable;
  readonly options: StudyOptions;
  readonly study: LaterIndicator<ScriptId>;
}

const isSame = (a: StudyOptions, b: StudyOptions) =>
  (Object.keys(a) as (keyof StudyOptions)[]).every((name) => a[name] === b[name]);

/** Options for the next `update`: the page can go on with its objects. */
const ownCopy = (options: ScriptsOptions, { blocked }: Settings): ScriptsOptions => ({
  ...options,
  blocked,
  limits: { ...options.limits },
});

/** Puts the parts together: the list, the studies made of it, and the sandbox that they run in. */
export function createScripts(
  options: ScriptsOptions,
  { time, clock, page, openFrame, channel, openTab }: OutsideOfScripts,
): Scripts {
  let settings = checkedOptions(options);
  let isLoaded = false;
  let isDestroyed = false;
  const listeners = new Set<() => void>();
  const given = new Map<ScriptId, Given>();

  /** Code of the page. What it throws holds up nothing of ours. */
  const call = (run: () => void, name: string) => {
    try {
      run();
    } catch (cause) {
      report(because(`${name} threw`, cause));
    }
  };
  const report = pageErrors('scripts', () => settings.onError);
  const isBlocked = (id: ScriptId) => settings.blocked === 'all' || settings.blocked.includes(id);

  const crashNote = new CrashNote(settings.crashNote, report);
  const refresh = () => {
    state = stateNow();
    // One of them can end another one.
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) {
        call(listener, 'a listener');
      }
    }
  };
  const runs = new Runs(settings.sandbox, {
    clock,
    visible: page.visible,
    limit: () => settings.run,
    openFrame,
    channel,
    report,
    changed: refresh,
  });
  /** What the page has set counts for whatever wants to run something: a study, and the trial of a save. */
  const runner: Runner = {
    async run(request, text, signal) {
      const { id, bars, isTrial } = request;
      if (isBlocked(id)) {
        return BLOCKED;
      }
      if (bars.length <= settings.bars) {
        return runs.run(request, text, signal);
      }
      // The chart wants a value for each bar, and nobody looks at those of a trial.
      return isTrial ? runs.run({ ...request, bars: bars.slice(-settings.bars) }, text, signal) : TOO_MUCH_HISTORY;
    },
    stop: (id, version) => runs.stop(id, version),
  };
  const around = {
    runner,
    crashNote,
    isBlocked,
    tell: onceEach((error) => call(() => settings.onScriptError?.(error), '"onScriptError"')),
  };

  /** The same object as long as the version and its options are the same, or every chart would run it again. */
  const studyFor = (script: Runnable, name: string) => {
    const { id, versionId, program } = script;
    const { lag, bars, runs } = settings;
    const options = { lag, bars, runs, blocked: isBlocked(id), name };
    const before = given.get(id);
    // A server can give another text under the same `versionId`.
    const isSameText = before !== undefined && runningText(before.script) === runningText(script);
    if (isSameText && before.script.versionId === versionId && isSame(before.options, options)) {
      return before.study;
    }
    const old = before?.script.program;
    // A version whose source does not work can have the program of the one before.
    if (old && (!isSameText || old.version !== program.version || old.code !== program.code)) {
      runner.stop(id, old.version);
    }
    const study = studyOf(script, options, around);
    given.set(id, { script, options, study });
    return study;
  };
  const listChanged = () => {
    editing?.listed();
    refresh();
  };
  const library = new Library(settings.storage, {
    studyOf: studyFor,
    title: () => settings.title,
    clock,
    report,
    changed: listChanged,
  });

  const { writing } = settings;
  const editing =
    writing &&
    new ScriptWriting({
      ...writing,
      runner,
      clock,
      time,
      isBlocked,
      report,
      tabs: openTab(),
      storedOf: (id) => library.list.scripts.find((each) => each.id === id),
      put: (script) => library.put(script),
      drop(id) {
        deleted.add(id);
        library.drop(id);
      },
      reload: () => library.load(),
      changed: () => refresh(),
    });
  /** On this page, also while the list has a problem. */
  const deleted = new Set<ScriptId>();
  const inCharts = new WeakMap<Owner, PartsInChart<ScriptId>>();

  const waitingNow = () => {
    let waiting: ScriptsState['waiting'] = null;
    call(() => (waiting = writing?.storage.waiting?.() ?? null), '"waiting" of "storage"');
    const { ids, problem } = (waiting as ScriptsState['waiting']) ?? { ids: [], problem: null };
    if (!ids.length) {
      return null;
    }
    // A server has written the reason.
    return { ids, problem: problem && (isShownText(problem) ? problem : { text: texts.noAnswer }) };
  };

  const stateNow = (): ScriptsState => {
    const { list } = library;
    // Of a list with a problem nobody knows what is missing. In a whole one it was deleted, here or in another tab.
    const isWhole = list.status === 'ready' && !list.problem;
    // A chart can still have them. Its row says why there are no values, and takes one again that comes back.
    const isGone = (id: ScriptId) =>
      (isWhole || isBlocked(id) || deleted.has(id)) && !list.scripts.some((each) => each.id === id);
    const gone = [...given.values()].filter(({ script }) => isGone(script.id));
    const unfinished = gone.map(({ script: { id, name } }) => ({
      id,
      name,
      note: { text: isBlocked(id) ? texts.blocked : texts.missing },
    }));
    const groups = gone.length
      ? [...list.groups, { title: { text: settings.title }, indicators: [], unfinished }]
      : list.groups;
    const versions = Object.fromEntries(
      list.scripts.map(({ id, versionId, runningSource }) => [
        id,
        { versionId, lastWorking: runningSource !== undefined },
      ]),
    );
    const { onlyHere, remove, earlier: history } = writing?.storage ?? {};
    const ofWriting = {
      waiting: waitingNow(),
      unsaved: editing?.unsaved ?? {},
      keepsUnsaved: editing?.keepsUnsaved ?? false,
      onlyHere: onlyHere === true,
      canRemove: remove !== undefined,
      hasEarlier: history !== undefined,
    };
    return {
      ...list,
      groups,
      versions,
      missing: { text: onlyHere ? texts.elsewhere : texts.missing },
      sandbox: runs.status,
      ...ofWriting,
    };
  };
  let state = stateNow();

  const load = () => {
    if (!isLoaded) {
      editing?.takeOver();
    }
    isLoaded = true;
    library.load();
  };
  const needAlive = () => {
    if (isDestroyed) {
      throw new Error('scripts: used after destroy()');
    }
  };
  const needEditing = () => {
    needAlive();
    if (!editing) {
      throw new Error('scripts: writing needs "unsent", and "save" in "storage"');
    }
    return editing;
  };
  const endLeave = page.onLeave(() => crashNote.leave());
  let optionsNow = ownCopy(options, settings);

  return {
    prefix: 'script:',
    get state() {
      return state;
    },
    watch(listener) {
      needAlive();
      // One that is given twice is called twice, and each call of this ends its own.
      const own = () => listener();
      listeners.add(own);
      if (!isLoaded) {
        load();
      }
      call(own, 'a listener');
      return () => void listeners.delete(own);
    },
    reload() {
      needAlive();
      load();
    },
    inChart(chart) {
      const parts = inCharts.get(chart) ?? {};
      inCharts.set(chart, parts);
      return parts;
    },
    create: (source, isExample) => needEditing().create(source, isExample),
    write: (id, source, madeFrom) => needEditing().write(id, source, madeFrom),
    earlier: async (id, signal) => needEditing().earlier(id, signal),
    save: (id, trial) => needEditing().save(id, trial),
    remove: (id) => needEditing().remove(id),
    update(changes) {
      needAlive();
      for (const name of ['sandbox', 'storage', 'unsent']) {
        if (name in changes) {
          throw new RangeError(`scripts: "${name}" cannot be updated`);
        }
      }
      const next = { ...optionsNow, ...changes };
      const before = settings;
      settings = checkedOptions(next);
      optionsNow = ownCopy(next, settings);
      if ('crashNote' in changes) {
        crashNote.setPlace(settings.crashNote);
      }
      const shownOf = ({ blocked, lag, bars, runs, title }: typeof settings) =>
        JSON.stringify([blocked, lag, bars, runs, title]);
      if (shownOf(before) === shownOf(settings)) {
        return;
      }
      runs.stopAll(isBlocked);
      const old = state;
      library.renew();
      // There is no list, but perhaps one that is blocked now.
      if (state === old) {
        refresh();
      }
    },
    destroy() {
      if (isDestroyed) {
        return;
      }
      isDestroyed = true;
      listeners.clear();
      editing?.destroy();
      library.destroy();
      runs.destroy();
      endLeave();
    },
  };
}
