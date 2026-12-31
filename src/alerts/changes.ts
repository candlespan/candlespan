import type { Clock } from '../clock.ts';
import { newKey } from '../new-key.ts';
import { because, isObject } from '../tell-page.ts';
import { isText } from './read.ts';
import { LIMIT, POLL, type SourceList } from './source.ts';
import { texts } from './texts.ts';
import type { Alert, AlertChange, AlertFields, AlertSource } from './types.ts';

export type NewValue = Extract<AlertChange, { kind: 'create' }>['value'];

type Saved = AlertFields & Pick<Alert, 'bar'>;

export interface ChangesParts {
  readonly source: AlertSource;
  readonly clock: Clock;
  readonly list: Pick<SourceList, 'alerts' | 'state' | 'begin' | 'take' | 'wrote' | 'read'>;
  report(error: unknown): void;
  /** Something is being written, or is not any more. */
  changed(): void;
}

/** What was sent, and nobody knows yet how it ended. */
interface Open {
  readonly change: AlertChange;
  /** As it was when this was sent. */
  readonly before: Alert | undefined;
  /** The ids of the list when it was sent, and those of others since: a server can give a new alert an id of its own. */
  readonly known: Set<string>;
  /** The number of the question whose list shows how it ended, or a later one. Null: the request itself is open. */
  from: number | null;
  /** When the source has said that it is saved. */
  savedAt: number | null;
  resolve(alert: Alert | null): void;
  reject(cause: Error): void;
}

/** Milliseconds until a list that does not show yet what is saved is asked for again. Each time twice as long. */
const AGAIN = 1000;

type Undo = { readonly before: Alert; readonly after: Alert | null };

export interface Changes {
  /** By id. */
  readonly open: ReadonlyMap<string, { readonly change: AlertChange }>;
  readonly canUndo: boolean;
  add(value: NewValue): Promise<Alert>;
  change(item: Alert, changes: Partial<Saved>): Promise<Alert>;
  remove(item: Alert): Promise<void>;
  undo(): Promise<void>;
  /** There is another list, of the question with this number. */
  took(begun: number): void;
  end(): void;
}

const sameNames = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((each) => b.includes(each));
const fieldsOf = ({ rule, text, paused, channels, bar }: Saved): Saved => ({
  rule,
  text,
  paused,
  channels,
  ...(bar && { bar }),
});
const sameRule = (a: AlertFields['rule'], b: AlertFields['rule']) => a.price === b.price && a.when === b.when;
/** After a split the bar of the same time has another open. */
const sameBar = (a: Saved['bar'], b: Saved['bar']) =>
  a?.time === b?.time && a?.interval === b?.interval && a?.open === b?.open;
const sameFields = (a: AlertFields, b: AlertFields) =>
  sameRule(a.rule, b.rule) && a.text === b.text && a.paused === b.paused && sameNames(a.channels, b.channels);
/** Each list brings new objects, so they are the same by what they say. */
export const sameAlert = (a: Alert, b: Alert) =>
  a.id === b.id && a.rev === b.rev && !a.fired === !b.fired && sameFields(a, b);

/** Writes for the trader: one request at a time for each alert, never twice, and never "saved" before a list shows it. */
export function changesOf({ source, clock, list, report, changed }: ChangesParts): Changes {
  const open = new Map<string, Open>();
  /** Each with what stops its clock. */
  const requests = new Map<AbortController, () => void>();
  let last: Undo | null = null;
  let isEnded = false;
  let wait = AGAIN;
  let cancelAgain = () => {};

  /** What the list says of a change. Undefined: not that it was done. */
  const shownOf = ({ change, known, savedAt }: Open): Alert | null | undefined => {
    const own = list.alerts.find(({ id }) => id === change.id);
    if (change.kind === 'remove') {
      return own ? undefined : null;
    }
    if (change.kind === 'change') {
      const isLater = change.basedOn === undefined || own?.rev === undefined || own.rev > change.basedOn;
      return own && isLater && (sameFields(own, change.value) || (own.fired && sameRule(own.rule, change.value.rule)))
        ? own
        : undefined;
    }
    const { symbolId, rule, tickSize = 0 } = change.value;
    const isNew = (each: Alert) => !known.has(each.id) && !open.has(each.id) && each.symbolId === symbolId;
    // Itself too: an alert that says the same as this one is found first.
    const added = [...open.values()].flatMap(({ change: each }) =>
      each.kind === 'create' && each.value.symbolId === symbolId ? [each.value] : [],
    );
    const awayOf = (each: Alert) => Math.abs(each.rule.price - rule.price);
    // A server that has saved it can have moved it to a step of its own, which nobody here knows: at most one percent away, or one step
    // of the symbol. The rest is as it was sent. Another device can have made one meanwhile too, so the nearest one counts. Rounded,
    // because 0.07 - 0.06 is above 0.01.
    const isMoved = (each: Alert) =>
      isNew(each) &&
      !added.some((other) => sameRule(other.rule, each.rule)) &&
      sameFields({ ...each, rule: { ...each.rule, price: rule.price } }, change.value) &&
      Math.round((awayOf(each) / Math.max(tickSize, Math.abs(rule.price) / 100)) * 1e6) <= 1e6;
    return (
      own ??
      list.alerts.find((each) => isNew(each) && sameFields(each, change.value)) ??
      (savedAt === null ? undefined : list.alerts.filter(isMoved).sort((a, b) => awayOf(a) - awayOf(b))[0]) ??
      // A server can have changed the text too, but it pauses nothing and tells the trader in no other way. And one that says what another
      // new one says is that one.
      list.alerts.find(
        (each) =>
          isNew(each) &&
          sameRule(each.rule, rule) &&
          each.paused === change.value.paused &&
          sameNames(each.channels, change.value.channels) &&
          !added.some((other) => sameFields(each, other)),
      )
    );
  };

  /** Why a change that a list does not show was not done. A new alert without an answer can still be on its way, and a second one must not follow it. */
  const reasonOf = ({ change }: Open, own: Alert | undefined) => {
    if (change.kind === 'create') {
      return texts.unsure;
    }
    return !own ? texts.gone : own.fired ? texts.fired : texts.notSaved;
  };
  /** Whether it is saved and the list has to be asked for again. */
  const settle = (each: Open): boolean => {
    const { change, before, savedAt } = each;
    const own = list.alerts.find(({ id }) => id === change.id);
    let shown = shownOf(each);
    let reason = reasonOf(each, own);
    if (shown === undefined && savedAt !== null) {
      // It was saved, and then somebody else was faster than the list.
      if (change.kind === 'change' && own && !sameAlert(own, before!)) {
        shown = own;
      } else if (change.kind !== 'change' || own) {
        // The list can come from a copy that is a moment behind.
        if (clock.now() - savedAt < LIMIT) {
          return true;
        }
        reason = texts.unshown;
      }
    }
    open.delete(change.id);
    if (shown) {
      for (const { known } of open.values()) {
        known.add(shown.id);
      }
    }
    if (shown !== undefined) {
      each.resolve(shown);
    } else {
      each.reject(new Error(reason));
    }
    return false;
  };

  const send = (change: AlertChange) =>
    new Promise<Alert | null>((resolve, reject) => {
      const { alerts } = list;
      const each: Open = {
        change,
        before: alerts.find(({ id }) => id === change.id),
        known: new Set(alerts.map(({ id }) => id)),
        from: null,
        savedAt: null,
        resolve,
        reject,
      };
      open.set(change.id, each);
      const begun = list.begin();
      const controller = new AbortController();
      const isOver = () => isEnded || !requests.has(controller);
      const over = () => {
        requests.get(controller)?.();
        requests.delete(controller);
      };
      /** Only a list that is asked for from now on can say how it ended. */
      const ask = () => {
        list.wrote();
        each.from = list.begin();
        list.read();
        changed();
      };
      const lose = (cause: unknown) => {
        if (isOver()) {
          return;
        }
        over();
        controller.abort();
        report(because('"save" of the source failed, and its list shows whether it was saved', cause));
        ask();
      };
      requests.set(
        controller,
        clock.after(LIMIT, () => lose(new Error(`no answer within ${LIMIT / 1000} seconds`))),
      );
      void Promise.resolve()
        // Who has asked for it can have signed out in the same moment, and was told that it is not done.
        .then(() => (isEnded ? undefined : source.save!(change, controller.signal)))
        .then((answer: unknown) => {
          if (isOver()) {
            return;
          }
          const refused = isObject(answer) ? (answer as { refused?: { text?: unknown } }).refused : undefined;
          if (refused !== undefined) {
            if (!isText(refused?.text)) {
              throw new TypeError('"refused" must be { text }');
            }
            over();
            open.delete(change.id);
            each.reject(new Error(refused.text));
            // Who refuses often knows something newer.
            return ask();
          }
          each.savedAt = clock.now();
          wait = AGAIN;
          if (answer != null) {
            each.from = begun;
            // Its list settles this one, unless another write has ended since.
            if (list.take(answer, begun)) {
              if (isOver()) {
                return;
              }
              over();
              list.wrote();
              return changed();
            }
          }
          over();
          ask();
        })
        .catch((cause: unknown) => {
          // Its time is up, the signal has stopped it, and the list was asked how it ended.
          if (isOver()) {
            return;
          }
          each.savedAt = null;
          each.from = null;
          lose(cause);
        });
      changed();
    });

  /** Throws for a trader why it cannot be sent now. */
  const check = (item?: Alert): void => {
    if (isEnded) {
      throw new Error(texts.otherList);
    }
    if (!source.save) {
      throw new Error(texts.readOnly);
    }
    if (list.state !== 'ready') {
      throw new Error(texts.unavailable);
    }
    if (!item) {
      return;
    }
    if (open.has(item.id)) {
      throw new Error(texts.saving);
    }
    const now = list.alerts.find(({ id }) => id === item.id);
    if (!now) {
      throw new Error(texts.gone);
    }
    if (!sameAlert(now, item)) {
      throw new Error(now.fired ? texts.fired : texts.changed);
    }
  };

  const add = async (value: NewValue): Promise<Alert> => {
    check();
    last = null;
    return (await send({ kind: 'create', requestId: newKey(), id: newKey(), value }))!;
  };
  const change = async (item: Alert, changes: Partial<Saved>): Promise<Alert> => {
    check(item);
    if (item.fired) {
      throw new Error(texts.fired);
    }
    const value = { ...fieldsOf(item), ...changes };
    if (sameFields(value, item) && sameBar(value.bar, item.bar)) {
      return item;
    }
    last = null;
    const after = (await send({ kind: 'change', requestId: newKey(), id: item.id, value, basedOn: item.rev }))!;
    // It can be what somebody else has made of it since. An undo would take that back too.
    last = sameFields(after, value) ? { before: item, after } : null;
    changed();
    return after;
  };
  const remove = async (item: Alert): Promise<void> => {
    check(item);
    last = null;
    await send({ kind: 'remove', requestId: newKey(), id: item.id, basedOn: item.rev });
    last = item.fired ? null : { before: item, after: null };
    changed();
  };
  const canUndo = () => {
    if (!last || !source.save || list.state !== 'ready') {
      return false;
    }
    const { after } = last;
    return !after || (!after.fired && !open.has(after.id) && list.alerts.some((each) => sameAlert(each, after)));
  };

  return {
    open,
    get canUndo() {
      return canUndo();
    },
    add,
    change,
    remove,
    async undo() {
      if (!canUndo()) {
        return;
      }
      const own = last!;
      const { before, after } = own;
      try {
        if (after) {
          await change(after, fieldsOf(before));
        } else {
          await add({ ...fieldsOf(before), symbolId: before.symbolId, tickSize: before.tickSize });
        }
        last = null;
      } catch (cause) {
        const { message } = cause as Error;
        // It was not done, so it can be tried again. Not where it can still appear: that would make two of it.
        if (!isEnded && message !== texts.unsure && message !== texts.unshown) {
          last ??= own;
        }
        throw cause;
      } finally {
        changed();
      }
    },
    took(begun) {
      const behind = [...open.values()].filter((each) => each.from !== null && begun >= each.from && settle(each));
      if (!behind.length) {
        return;
      }
      // Once for all of them.
      cancelAgain();
      cancelAgain = clock.after(wait, () => list.read());
      wait = Math.min(POLL, wait * 2);
    },
    end() {
      if (isEnded) {
        return;
      }
      isEnded = true;
      last = null;
      cancelAgain();
      const all = [...open.values()];
      open.clear();
      const waiting = [...requests];
      requests.clear();
      for (const [controller, cancel] of waiting) {
        cancel();
        controller.abort();
      }
      for (const each of all) {
        each.reject(new Error(texts.otherList));
      }
    },
  };
}
