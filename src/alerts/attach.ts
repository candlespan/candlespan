import type { Clock } from '../clock.ts';
import { hasTouch } from '../controls/button.ts';
import { pageButton } from '../controls/page-button.ts';
import { plusAtCrosshair } from '../controls/price-plus.ts';
import { hitList } from '../hit-list.ts';
import type { ModuleChart } from '../module-types.ts';
import { browserPageLife } from '../page-life.ts';
import type { ChartState } from '../types.ts';
import { symbolName, tickOf, type Board } from './board.ts';
import { changesOf, sameAlert, type Changes } from './changes.ts';
import { alertsDialog } from './dialog.ts';
import { Here } from './here.ts';
import { hitsAt } from './hits.ts';
import { holdAlert, type HeldAlert } from './hold.ts';
import { BELL } from './icons.ts';
import { AlertLayer } from './layer.ts';
import { alertItems, type AlertActions } from './menu.ts';
import { firedSince } from './news.ts';
import { notifyOn } from './notify.ts';
import { checkColor, readOptions } from './options.ts';
import { Seat } from './seat.ts';
import { listOf, type SourceList } from './source.ts';
import { texts } from './texts.ts';
import type { Alert, AlertsApi, AlertsHere, AlertsNow, AlertSource, Fired } from './types.ts';
import { nearest, readChanges, readNew } from './values.ts';
import { firedText, firedTitle, missedText, notStoredText, priceText, stoppedText, type Words } from './words.ts';

export interface Outside {
  readonly clock: Clock;
  /** Unix milliseconds. */
  wall(): number;
  canPaint(css: string): boolean;
  /** How wide a text is, in CSS pixels. */
  measure(text: string, font: string): number;
}

const isHere = (source: AlertSource | AlertsHere): source is AlertsHere => 'onlyHere' in source && source.onlyHere;
const NONE: readonly Alert[] = Object.freeze([]);
/** Milliseconds: long enough to read a sentence twice. */
const PROBLEM = 8000;
const NO_IDS: readonly string[] = Object.freeze([]);
/** Milliseconds without a picture, and nothing is drawn: the page is in the background. */
const UNDRAWN = 1000;

/** Puts the parts together for one chart. */
export function attachAlerts(
  chart: ModuleChart,
  initial: ReturnType<typeof readOptions>,
  { clock, wall, canPaint, measure }: Outside,
) {
  let { given, options } = initial;
  checkColor(options, canPaint);
  const { main, notice, redraw, reportError, text } = chart;
  let state!: ChartState;
  /** The one that a trader moves now. */
  let held: HeldAlert | null = null;
  /** Why the last thing that a trader did was not done. */
  let problem: string | null = null;
  let cancelProblem = () => {};
  let account: { readonly list: SourceList; readonly changes: Changes; readonly here: Here | null } | null = null;
  let now: AlertsNow = Object.freeze({ all: NONE, active: NONE, status: 'off', pending: NO_IDS, canUndo: false });
  const listeners = new Set<() => void>();
  const seat = new Seat(chart);
  const page = browserPageLife(clock);
  let cancelUndrawn: (() => void) | null = null;
  const words = (): Words => ({
    text,
    locale: state.language.locale,
    timezone: state.timezone ?? state.info?.timezone ?? 'UTC',
  });

  const activeOf = (all: readonly Alert[]) => {
    const data = seat.watched;
    const waiting = data
      ? all.filter(({ symbolId, paused, fired }) => symbolId === data.symbol.id && !paused && !fired)
      : NONE;
    return account?.here ? account.here.stand(waiting, state, data) : waiting;
  };
  const tellFired = (alert: Alert) => {
    const own = board();
    const tickSize = tickOf(alert, own);
    notify.fired({
      id: alert.id,
      title: firedTitle(symbolName(alert.symbolId, own), alert, tickSize, own.words),
      detail: [alert.text, firedText(alert.fired!, tickSize, own.words)].filter(Boolean).join(' · '),
    });
    // What the page does with it is not the matter of the chart.
    void (async () => options.onFire?.(alert as Alert & { readonly fired: Fired }))().catch(reportError);
  };
  const tell = () => {
    for (const listener of [...listeners]) {
      try {
        if (listeners.has(listener)) {
          listener();
        }
      } catch (error) {
        reportError(error);
      }
    }
  };
  const same = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((each, i) => each === b[i]);
  const refresh = () => {
    const { list, changes } = account ?? {};
    const all = list?.alerts ?? NONE;
    const [active, pending] = [activeOf(all), [...(changes?.open.keys() ?? [])]];
    const next: AlertsNow = {
      all,
      active: same(active, now.active) ? now.active : Object.freeze(active),
      status: list?.state ?? 'off',
      pending: same(pending, now.pending) ? now.pending : Object.freeze(pending),
      canUndo: changes?.canUndo ?? false,
    };
    if ((Object.keys(next) as (keyof AlertsNow)[]).every((key) => next[key] === now[key])) {
      return;
    }
    now = Object.freeze(next);
    redraw();
    tell();
  };
  /** What is wrong with the alerts of this symbol. */
  let worst: 'stopped' | 'missed' | null = null;
  /** What a trader has to know without opening the list. */
  const said = (): string | null => {
    const { list, here } = account ?? {};
    const lost = here?.notStored;
    if (lost) {
      return notStoredText(symbolName(lost.symbolId, board()), lost, tickOf(lost, board()), words());
    }
    if (list?.state === 'failed') {
      return text('Alerts unavailable');
    }
    if (worst) {
      return worst === 'stopped' ? stoppedText(words()) : missedText(words());
    }
    return list?.isSlow ? text('Loading alerts') : null;
  };
  const show = () => {
    refresh();
    worst = account?.here?.worstOf(now.all) ?? null;
    notice(problem ?? said());
    drawButton();
    dialog.refresh();
  };

  const endAccount = () => {
    held = null;
    setProblem(null);
    // First: a source can call back while it is stopped.
    const before = account;
    account = null;
    before?.list.end();
    before?.changes.end();
    before?.here?.end();
    // Nothing of an account stays for the next person.
    dialog.close();
    notify.clear();
  };
  const setSource = () => {
    endAccount();
    const { source } = options;
    if (source) {
      const news = firedSince();
      const list = listOf({
        source,
        clock,
        report: reportError,
        changed: show,
        took(begun) {
          changes.took(begun);
          // In this browser only the tab that was first tells of it.
          if (here) {
            return;
          }
          // The page can sign out when it hears of one, and then the others are no matter of who comes next.
          for (const each of news(list.alerts)) {
            if (account?.list === list) {
              tellFired(each);
            }
          }
        },
      });
      const changes = changesOf({ source, clock, list, report: reportError, changed: show });
      const here = isHere(source)
        ? new Here({ source, list, chart, clock, wall, page, changed: show, fired: tellFired })
        : null;
      account = { list, changes, here };
    }
    show();
  };
  function setProblem(next: string | null): void {
    problem = next;
    cancelProblem();
    cancelProblem = next ? clock.after(PROBLEM, () => (setProblem(null), show())) : () => {};
  }
  /** To the trader who began it. */
  const tellWhy = (own: typeof account, { message }: Error) => {
    if (account !== own || !own) {
      return;
    }
    setProblem(text(message));
    show();
  };
  /** For what a trader does on the chart: whatever speaks against it stands there for a while. */
  const attempt = (write: () => Promise<unknown>) => {
    setProblem(null);
    show();
    const own = account;
    // A wrong value is no matter of the trader.
    write().catch((error: Error) => (error instanceof TypeError ? reportError(error) : tellWhy(own, error)));
  };
  /** Of the account that is there now. */
  const writes = () => {
    if (!account) {
      throw new Error(texts.otherList);
    }
    return account.changes;
  };

  /** Whoever confirms a price sees the bars of now. */
  const barNow = (symbolId: string) => {
    const bar = symbolId === seat.now?.symbol.id && account?.here?.bar;
    return bar && { bar };
  };

  const canWrite = () => !!options.source?.save && account?.list.state === 'ready';
  const board = (): Board => {
    const data = seat.now;
    return {
      now,
      words: words(),
      canWrite: canWrite(),
      isHere: !!account?.here,
      available: options.available,
      channels: options.channels,
      symbol: data?.symbol ?? null,
      last: data?.bars.at(-1)!.close ?? null,
      reasonOf: (alert) => account?.here?.reasonOf(alert) ?? null,
    };
  };
  const notify = notifyOn({ chart, open: () => dialog.openList(), changed: () => dialog.refresh() });
  const dialog = alertsDialog({
    chart,
    board,
    notify,
    problem: () => problem,
    form: () => options.form,
    actions: { pause: (...given) => actions.pause(...given), remove: (item) => actions.remove(item) },
    save({ item, symbolId }, { rule: { price, when }, ...fields }) {
      const own = account;
      setProblem(null);
      const written = item
        ? api.change(item, { ...fields, rule: { kind: 'price', price, when } })
        : api.add({ ...fields, symbolId, price, when });
      // A form closes when somebody else has changed its alert, and takes the reason with it.
      written.catch((error: Error) => error instanceof TypeError || tellWhy(own, error));
      return written;
    },
    undo: () => attempt(() => api.undo()),
    retry: () => api.reload(),
    toggled: () => drawButton(),
  });
  const button = pageButton(chart, () => dialog.openList(button.element));
  function drawButton(): void {
    const look = { iconOnly: false, place: 'end', look: 'quiet', disabled: false } as const;
    button.show(options.controls ? { label: text('Alerts'), icon: BELL, ...look } : null, { open: dialog.isOpen });
  }
  /** The one that is drawn now, if nobody has changed it since. */
  const isThere = (alert: Alert) =>
    !!account && !account.changes.open.has(alert.id) && now.active.some((each) => sameAlert(each, alert));
  const editAt = (item: Alert, price = item.rule.price) =>
    dialog.openForm({ item, symbolId: item.symbolId, fields: { ...item, rule: { ...item.rule, price } } });
  const actions: AlertActions = {
    edit: (item) => editAt(item),
    pause: (item, paused) => attempt(() => api.change(item, { paused })),
    remove: (item) => attempt(() => api.remove(item)),
  };
  const setHeld = (next: HeldAlert | null) => {
    held = next;
    redraw();
  };
  const written = (price: number) => priceText(price, state.info?.tickSize, words());
  const nameOf = ({ rule }: Alert) => text('Alert {price}', { price: written(rule.price) });
  const begin = (symbolId: string, price: number) => {
    // A menu can be older than a sign out, or another symbol.
    if (canWrite() && seat.now?.symbol.id === symbolId) {
      dialog.openForm({
        item: null,
        symbolId,
        fields: { rule: { kind: 'price', price, when: options.available[0]! }, text: '', paused: false, channels: [] },
      });
    }
  };
  /** Null: nobody can add one there. */
  const newAt = (value: number) => {
    const symbol = seat.now?.symbol;
    if (!symbol || !canWrite() || !options.available.length) {
      return null;
    }
    const price = nearest(value, symbol.tickSize);
    const label = text('Add alert at {price}…', { price: written(price) });
    return { price, item: { key: 'add-alert', label, icon: BELL, run: () => begin(symbol.id, price) } };
  };

  chart.watch((next) => {
    if (state && state.info?.id !== next.info?.id) {
      plus?.close();
    }
    if (state && state.language !== next.language) {
      plus?.remove();
      plus = null;
      setPlus();
    }
    state = next;
    seat.setState(next);
    show();
    if (next.status !== 'ready' || seat.now) {
      return;
    }
    cancelUndrawn ??= clock.after(UNDRAWN, () => {
      cancelUndrawn = null;
      if (seat.now) {
        return;
      }
      seat.notDrawn();
      show();
    });
  });
  // What a socket has told meanwhile is lost, and it does not always know.
  const leavePage = page.watch((woke) => woke && account?.list.read());
  setSource();
  const layer: AlertLayer = new AlertLayer({
    seat,
    measure,
    hasFinger: hasTouch,
    needsBefore: (time) => account?.here?.needsBefore(time) ?? false,
    held: () => held,
    hits(painted, at) {
      const own = account;
      // Of the same person too.
      const isSame = (alert: Alert) => account === own && isThere(alert);
      return hitsAt(painted, at, {
        isThere: isSame,
        guarded: hitList,
        icon: BELL,
        title: nameOf,
        press: (alert) => (canWrite() ? editAt(alert) : dialog.openList()),
        items: (alert) => (canWrite() ? alertItems(alert, text, actions) : []),
        drag: canWrite()
          ? (alert, start) =>
              holdAlert(alert, start, {
                show: setHeld,
                isThere: isSame,
                tickSize: state.info!.tickSize,
                frame: () => layer.frame!,
                drop: (item, price) => attempt(() => api.change(item, { rule: { ...item.rule, price } })),
                // It can have been cut there, so nobody has chosen this price yet.
                ask: editAt,
              })
          : undefined,
      });
    },
    // The bars of a symbol come after its state, so only a frame knows both.
    active() {
      const active = activeOf(now.all);
      if (!same(active, now.active) || (account?.here?.worstOf(now.all) ?? null) !== worst) {
        queueMicrotask(show);
      }
      return active;
    },
    saving: () =>
      [...(account?.changes.open.values() ?? [])].flatMap(({ change }) => {
        const symbolId =
          change.kind === 'create' ? change.value.symbolId : now.all.find(({ id }) => id === change.id)?.symbolId;
        return change.kind !== 'remove' && !change.value.paused && symbolId === seat.now?.symbol.id
          ? [change.value.rule.price]
          : [];
      }),
    savingWords: (price) => text('Saving {price}', { price: written(price) }),
    words: (alerts, price) =>
      alerts.length > 1
        ? text('Alerts: {count}', { count: alerts.length })
        : text('Alert {price}', { price: written(price) }),
    color: () => options.color,
  });
  main.addLayer(layer);

  const api: AlertsApi = {
    get now() {
      return now;
    },
    watch(listener) {
      const own = () => listener();
      listeners.add(own);
      own();
      return () => void listeners.delete(own);
    },
    get isOpen() {
      return dialog.isOpen;
    },
    open: (at) => dialog.isOpen || dialog.openList(at),
    close: dialog.close,
    create({ symbolId, price }) {
      const found = symbolId === seat.now?.symbol.id ? newAt(price) : null;
      if (!found) {
        throw new Error(canWrite() ? texts.otherSymbol : texts.readOnly);
      }
      found.item.run();
    },
    edit(item) {
      if (!canWrite()) {
        throw new Error(texts.readOnly);
      }
      if (item.symbolId !== seat.now?.symbol.id) {
        throw new Error(texts.otherSymbol);
      }
      if (item.fired || !now.all.some((each) => sameAlert(each, item))) {
        throw new Error(item.fired ? texts.fired : texts.changed);
      }
      editAt(item);
    },
    add: async (alert) => writes().add({ ...readNew(alert, seat.now?.symbol, options), ...barNow(alert.symbolId) }),
    change: async (item, changes) =>
      writes().change(item, {
        ...readChanges(item, changes, seat.now?.symbol, options),
        ...(changes.rule && barNow(item.symbolId)),
      }),
    remove: async (item) => writes().remove(item),
    undo: async () => writes().undo(),
    reload: () => account?.list.retry(),
    update(changes) {
      const next = readOptions(given, changes);
      checkColor(next.options, canPaint);
      const isOther = next.options.source !== options.source;
      ({ given, options } = next);
      if ('source' in changes) {
        seat.sourceGiven();
      }
      if (isOther) {
        setSource();
      }
      setPlus();
      redraw();
      show();
    },
  };
  chart.addMenu({
    items({ area, price }) {
      const found = (area === 'plot' || area === 'price-axis') && price !== null ? newAt(price) : null;
      return found && { items: [found.item] };
    },
  });
  let plus: ReturnType<typeof plusAtCrosshair> | null = null;
  const setPlus = () => {
    if (options.plus === !!plus) {
      return;
    }
    plus?.remove();
    plus = options.plus
      ? plusAtCrosshair(chart, {
          name: text('New alert at this price'),
          part: 'alert-plus',
          has: () => !!seat.now && canWrite(),
          at(value) {
            const { price, item } = newAt(value) ?? { price: value };
            return { price, text: text('At {price}', { price: written(price) }), items: item ? [item] : [] };
          },
        })
      : null;
  };
  setPlus();

  return {
    api,
    cleanup() {
      plus?.remove();
      cancelUndrawn?.();
      leavePage();
      listeners.clear();
      dialog.leave();
      endAccount();
      notify.leave();
      button.show(null);
    },
  };
}
