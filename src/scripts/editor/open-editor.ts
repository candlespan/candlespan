// All of the editor but its door. Loaded when one is opened for the first time.
import type { Clock } from '../../clock.ts';
import { hasTouch } from '../../controls/button.ts';
import { focusedIn } from '../../controls/element.ts';
import type { MenuOpener } from '../../controls/menu-button.ts';
import { openValueForm } from '../../controls/value-form.ts';
import type { ModuleChart } from '../../module-types.ts';
import type { ScriptEditorOptions } from '../editor.ts';
import { exportScripts, readScripts, type ScriptFile, type ScriptsJson } from '../files.ts';
import { texts } from '../texts.ts';
import type { ScriptId, Scripts, Trial } from '../types.ts';
import { aboveKeyboard } from './above-keyboard.ts';
import { changingField } from './changing-field.ts';
import { EarlierTexts } from './earlier.ts';
import type { Help } from './functions-view.ts';
import type { PaneColors } from './messages.ts';
import type { Importing } from './importing.ts';
import { actionsOf, EXPORT_ALL, IMPORT, listOf, NEW, RELOAD, SAMPLE, type Action } from './menus.ts';
import { monacoFrame } from './monaco-frame.ts';
import { download, pickFile } from './page-files.ts';
import { createPanel, type Panel } from './panel.ts';
import { plainField } from './plain-field.ts';
import { SAMPLES } from './samples.ts';
import { EditorSession } from './session.ts';
import type { TextPane, TextPaneEvents } from './text-pane.ts';

/** CSS pixels. In less Monaco has no room for its lists. */
const LEAST_WIDTH = 420;

export interface OpenedEditor {
  readonly open: ScriptId | null;
  show(id?: ScriptId): void;
  hide(): void;
  /** The chart or the module goes. */
  leave(): void;
}

/** `moved`: `open` can be another one. */
export function openEditor(
  chart: ModuleChart,
  scripts: Scripts,
  { monaco, place = 'side', onExport = download, examples = SAMPLES }: Omit<ScriptEditorOptions, 'scripts'>,
  clock: Clock,
  moved: () => void,
): OpenedEditor {
  const { text, reportError } = chart;
  let trial: Trial | null = null;
  let language = 'en';
  let shown: { readonly panel: Panel; readonly field: TextPane; shrink(): void; takeOff(): void } | undefined;
  let isLarge = false;
  /** Its view is open. */
  let importing: Importing | null = null;
  /** The last one, which "Undo" takes back until something else is deleted. */
  let imported: Importing | null = null;
  let earlier: EarlierTexts | null = null;
  let help: Help | null = null;
  /** Scripts in the last file, until something is typed. */
  let exportedCount: number | null = null;
  let locale: string | undefined;

  chart.main.addLayer({
    update: ({ bars, symbol, interval, complete }) => void (trial = { bars, symbol, interval, complete }),
    draw() {},
  });

  const session = new EditorSession({
    scripts,
    examples,
    trial: () => trial,
    inChart: () => scripts.inChart(chart.scope()),
    changed: () => showState(),
    begins: () => showText(),
  });
  const showText = () => {
    const { textId, text: source } = session;
    shown?.field.show({ textId, text: source, label: text(session.name), cursor: 0 });
  };
  const showState = () => {
    if (!shown) {
      return;
    }
    moved();
    const { stored, deleted, aside, isUnsaved, isForeign, copiedFrom, outcome, checked } = session;
    const { onlyHere, canRemove, hasEarlier: hasHistory, keepsUnsaved, waiting, status, problem } = scripts.state;
    const undoable =
      imported?.done && canRemove
        ? text('Imported: {count}', { count: imported.done })
        : deleted
          ? text('{script} deleted', { script: deleted.name })
          : aside && text('The other version is open');
    const working = (stored?.runningSource !== undefined && stored.program?.version) || null;
    const hasError = stored !== undefined && (!stored.program || stored.runningSource !== undefined);
    shown.panel.show({
      list: listOf(text, session, scripts.state, examples),
      actions: actionsOf(text, session),
      undoable,
      version: stored?.version ?? null,
      isUnsaved,
      isForeign,
      copiedFrom,
      hasError,
      working,
      // What somebody else has saved can be gone since then.
      outcome: outcome?.type === 'newer' && !stored ? { ...outcome, script: null } : outcome,
      importing,
      canRemove,
      hasEarlier: hasHistory && stored !== undefined,
      canDelete: canRemove || !stored,
      earlier,
      help,
      locale,
      checked,
      isLarge,
      onlyHere,
      waiting,
      exported: exportedCount,
      canExport: status === 'ready' && !problem,
      endsWithPage: isUnsaved && !keepsUnsaved && !session.isUntouched(session.text),
    });
    shown.field.mark(
      outcome?.type !== 'saved'
        ? []
        : outcome.problems.flatMap(({ line, column, text: problem, values }) =>
            line === null ? [] : [{ line, column, text: text(problem, values) }],
          ),
    );
  };
  const save = (textId?: number) => void session.save(textId).catch(reportError);

  const guard = (run: () => void) => {
    try {
      run();
    } catch (cause) {
      reportError(cause);
    }
  };
  const exported = (id?: ScriptId) => guard(() => exportScripts(scripts, id).forEach((file) => onExport(file)));
  const exportAll = () =>
    guard(() => {
      const files = exportScripts(scripts);
      files.forEach((file) => onExport(file));
      exportedCount = files.reduce((count, file) => count + (JSON.parse(file.text) as ScriptsJson).scripts.length, 0);
      showState();
    });
  const openFile = (file: ScriptFile | null, name: string) => {
    if (!shown) {
      return;
    }
    const found = file
      ? readScripts(file)
      : { scripts: [], left: [{ name, problem: { text: texts.tooLarge, values: { size: '20 MB' } } }] };
    const [one, ...others] = found.scripts;
    if (one && !others.length && !found.left.length) {
      // The trader sees it before anything of it runs.
      session.openText(one.source, true);
      return focusText();
    }
    endViews();
    importing = imported = session.import(found);
    showState();
  };
  /** Nothing but the text stands in the panel then. */
  const endViews = () => {
    importing?.stop();
    importing = null;
    earlier?.close();
    earlier = help = null;
  };
  const backToText = () => {
    endViews();
    showState();
    focusText();
  };
  const undoImport = async (last: Importing) => {
    // Else its text would come back as one that is not saved.
    if (last.has(session.id)) {
      session.open();
    }
    await last.undo();
    if ((!last.problem && !last.kept) || last === importing || !shown) {
      return;
    }
    // It says there what is left.
    endViews();
    importing = last;
    showState();
  };
  const showEarlier = () => {
    endViews();
    earlier = new EarlierTexts(session.id!, { scripts, changed: () => showState(), report: reportError });
    void earlier.load();
  };
  const openFunctions = async () => {
    endViews();
    const { FUNCTIONS, OF_A_BAR } = await import('./functions.ts');
    if (!shown || importing || earlier) {
      return;
    }
    help = { functions: FUNCTIONS, ofABar: OF_A_BAR, copied: null };
    showState();
  };
  /** Into the clipboard of the trader, and nowhere else. */
  const copyForAi = async () => {
    const all = (await import('./functions.ts')).forAi();
    // A page without https has no clipboard, and many a WebView refuses.
    const isCopied = await Promise.resolve()
      .then(() => navigator.clipboard.writeText(all))
      .then(
        () => true,
        () => false,
      );
    if (!isCopied) {
      guard(() => onExport({ name: 'candlespan-for-ai.txt', text: all }));
    }
    if (!help) {
      return;
    }
    help = { ...help, copied: isCopied ? 'as text' : 'as file' };
    showState();
  };
  const restore = async () => {
    const source = earlier?.picked?.source;
    if (source === undefined) {
      return;
    }
    backToText();
    await session.restore(source);
  };

  const rename = ({ host, place, focus }: MenuOpener) =>
    openValueForm(
      host,
      place(280),
      { title: text('Rename'), take: text('Save'), start: session.name, attributes: { maxlength: '60' } },
      {
        take: (name) => (session.rename(name.trim()) ? null : text('This name does not work')),
        close: (hadFocus) => hadFocus && focus(),
      },
    );

  const lookOf = (element: HTMLElement): { colors: PaneColors; dark: boolean } => {
    const style = getComputedStyle(element);
    const color = (name: string) => style.getPropertyValue(`--candlespan-${name}`);
    const names = ['text', 'muted-foreground', 'border', 'accent', 'ring', 'destructive'] as const;
    const colors = Object.fromEntries(names.map((name) => [name, color(name)])) as Omit<PaneColors, 'surface'>;
    return { colors: { ...colors, surface: style.backgroundColor }, dark: style.colorScheme === 'dark' };
  };

  const events: TextPaneEvents = {
    changed(textId, source) {
      exportedCount = null;
      session.write(textId, source);
      showState();
    },
    checked: (textId, marks) => session.check(textId, marks),
    save(textId, source) {
      session.write(textId, source);
      save(textId);
    },
  };
  /** There is only a finger. */
  const isPhone = () => hasTouch() && !matchMedia('(any-pointer: fine)').matches;
  /** Not on a phone: its keyboard would come, and the editor would cover the chart before anybody types. */
  const focusText = () => (isPhone() ? shown?.panel.focus() : shown?.field.focus());
  const fieldIn = (host: HTMLElement) => {
    isLarge = false;
    // The lists of Monaco end at the border of its frame, so it needs room.
    const fits = monaco !== undefined && !isPhone() && host.clientWidth >= LEAST_WIDTH;
    return changingField(
      {
        clock,
        report: reportError,
        plain: (own) => plainField(host, own),
        large: fits
          ? (own) => monacoFrame(host, { url: monaco, title: text('Script editor'), language, ...lookOf(host) }, own)
          : null,
        hasFocus: (element) => focusedIn(element) === element,
        switched(large) {
          isLarge = large;
          showState();
        },
      },
      events,
    );
  };

  const openScript = (open = () => session.open()) => {
    endViews();
    open();
    showState();
    focusText();
  };
  const put = () => {
    const panel = createPanel(text, isPhone(), {
      close: () => hide(),
      back: () => (importing || earlier || help ? backToText() : hide()),
      pick(key) {
        if (key === EXPORT_ALL) {
          return exportAll();
        }
        if (key === RELOAD) {
          return scripts.reload();
        }
        if (key === IMPORT) {
          return pickFile(openFile, reportError);
        }
        if (key.startsWith(SAMPLE)) {
          return openScript(() => session.openText(examples[Number(key.slice(SAMPLE.length))]!));
        }
        openScript(() => session.open(key === NEW ? undefined : (key as ScriptId)));
      },
      act(key, opener) {
        if ((key as Action) === 'rename') {
          return void rename(opener);
        }
        exported(session.id!);
      },
      create: () => openScript(),
      openEarlier: showEarlier,
      remove() {
        endViews();
        imported = null;
        void session.remove().catch(reportError);
      },
      undo() {
        if (!imported?.done && session.aside) {
          return session.undoTheirs();
        }
        void (imported?.done ? undoImport(imported) : session.undoRemove()).catch(reportError);
      },
      import: {
        pick: (found) => importing?.pick(found),
        start: () => void importing?.start().catch(reportError),
        stop: () => importing?.stop(),
        undo: () => void (importing && undoImport(importing).catch(reportError)),
        close: backToText,
      },
      pickEarlier: (version) => earlier?.pick(version),
      restore: () => void restore().catch(reportError),
      loadEarlier: () => void earlier?.load(),
      closeEarlier: backToText,
      openFunctions: () => void openFunctions().catch(reportError),
      functions: {
        pick(item) {
          backToText();
          void import('./functions.ts')
            .then(({ importOf }) =>
              shown?.field.insert(item.text, item.name === null ? null : importOf(session.text, item.name)),
            )
            .catch(reportError);
        },
        copy: () => void copyForAi().catch(reportError),
        close: backToText,
      },
      exportAll,
      // Where the browser asks the trader, the question makes sense now. Nothing depends on its answer.
      explained: () => void navigator.storage?.persist?.().catch(() => {}),
      save: () => save(),
      keepAsCopy: () => session.keepAsCopy(),
      openTheirs() {
        imported = null;
        session.openTheirs();
      },
      goBack() {
        void session.goBack().catch(reportError);
        focusText();
      },
      goTo: (line, column) => shown?.field.goTo(line, column),
    });
    const takeOff = chart.addElement(place, panel.element);
    const shrink = isPhone() ? aboveKeyboard(panel.element, panel.host, clock) : () => {};
    shown = { panel, takeOff, shrink, field: fieldIn(panel.host) };
  };
  const hide = () => {
    if (!shown) {
      return;
    }
    endViews();
    imported = exportedCount = null;
    session.close();
    const { panel, field, takeOff, shrink } = shown;
    shown = undefined;
    shrink();
    // The focus goes to the chart with the panel, so that comes first.
    takeOff();
    panel.destroy();
    field.close();
    moved();
  };

  chart.watch((state) => {
    const now = state.language.texts ? (state.language.locale ?? 'en') : 'en';
    const isOther = now !== language;
    language = now;
    ({ locale } = state.language);
    if (!shown) {
      return;
    }
    if (isOther) {
      // Monaco reads its words only when it starts.
      shown.field.close();
      shown = { ...shown, field: fieldIn(shown.panel.host) };
      showText();
    }
    showState();
    // The colors come to the elements with the next frame.
    requestAnimationFrame(() => {
      if (!shown) {
        return;
      }
      const { colors, dark } = lookOf(shown.panel.host);
      shown.field.color(colors, dark);
    });
  });
  const endWatch = scripts.watch(() => session.refresh());
  // An example that nobody has touched is no loss.
  const onLeave = (event: BeforeUnloadEvent) => {
    const { unsaved, keepsUnsaved } = scripts.state;
    if (!keepsUnsaved && Object.values(unsaved).some(({ source }) => !session.isUntouched(source))) {
      event.preventDefault();
    }
  };
  window.addEventListener('beforeunload', onLeave);

  return {
    get open() {
      return session.id;
    },
    show(id) {
      if (!shown) {
        put();
      }
      session.open(id);
      focusText();
      moved();
    },
    hide,
    leave() {
      endWatch();
      endViews();
      window.removeEventListener('beforeunload', onLeave);
      session.close();
      shown?.panel.destroy();
      shown?.field.close();
      shown = undefined;
    },
  };
}
