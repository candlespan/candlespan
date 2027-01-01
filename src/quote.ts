import { systemClock } from './clock.ts';
import { element, setText } from './controls/element.ts';
import { watchNarrow } from './controls/narrow.ts';
import { isPlace, noPlace, type ControlPlace } from './controls/place.ts';
import { delayedText } from './data/delayed.ts';
import { CALL_LIMIT, inTime } from './data/time-limit.ts';
import { withChanges } from './known-options.ts';
import type { ChartModule } from './module-types.ts';
import { readDate } from './time/hours.ts';
import type { ChartState, Readout, SymbolInfo } from './types.ts';

export type { ChartModule } from './module-types.ts';

/** The price that a change is counted from. The chart does not guess one: which close it is depends on the market. */
export interface QuoteBase {
  price: number;
  /** Its trading day, as in '2026-12-23'. */
  day: string;
  /** When another one counts, in Unix milliseconds. Then `since` is asked again. */
  until?: number | undefined;
}

export interface QuoteOptions {
  /** Null: there is none for this symbol. Without the option only the price is shown. */
  since?: ((symbol: Readonly<SymbolInfo>, signal: AbortSignal) => Promise<QuoteBase | null>) | undefined;
  /** 'top', 'end' or an element of the page. Default 'top'. */
  place?: ControlPlace | undefined;
}

export interface QuoteApi {
  /** What is missing stays as it is, `undefined` puts an option back to its default. */
  update(changes: Partial<QuoteOptions>): void;
}

/** An `until` that is over already must not ask without a pause, and neither must a failure. */
const LEAST_WAIT = 60_000;

function checkBase(base: QuoteBase | null): (QuoteBase & { date: number; until: number }) | null {
  if (base === null) {
    return null;
  }
  const { price, day, until } = base ?? {};
  const date = readDate(day);
  if (!Number.isFinite(price)) {
    throw new TypeError(`"since" has to give a price, not ${String(price)}`);
  }
  if (date === null) {
    throw new TypeError(`"since" has to give a day such as "2026-12-23", not ${String(day)}`);
  }
  if (until !== undefined && !Number.isFinite(until)) {
    throw new TypeError(`"until" has to be a time, not ${String(until)}`);
  }
  return { price, day, until: until ?? Infinity, date };
}

function withOptions(current: Partial<QuoteOptions>, changes: Partial<QuoteOptions>) {
  const options = withChanges<QuoteOptions>('quote', ['since', 'place'], current, changes);
  const { since, place = 'top' } = options;
  if (!isPlace(place)) {
    throw new TypeError(`quote: ${noPlace(place)}`);
  }
  if (since !== undefined && typeof since !== 'function') {
    throw new TypeError('quote: "since" has to be a function');
  }
  return { options, since, place };
}

/**
 * The close of the last bar in the row above the chart, and how far it is from a price that the page gives. Throws a `TypeError` for
 * a wrong option.
 */
export function quote(options: QuoteOptions = {}): ChartModule<'quote', QuoteApi> {
  const first = withOptions({}, options);
  return {
    name: 'quote',
    attach({ addElement, main, reportError, scope, text, watch, watchReadout }) {
      const box = element(
        null,
        'div',
        {
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          alignContent: 'center',
          minHeight: '36px',
          gap: '0 6px',
          fontVariantNumeric: 'tabular-nums',
        },
        { 'data-part': 'quote' },
      );
      const muted = { color: 'var(--candlespan-muted-foreground)' };
      const [name, price, stale, move] = [
        element(box, 'span', muted),
        element(box, 'span', { fontSize: '21px', lineHeight: '26px', fontWeight: '600' }),
        element(box, 'span', muted),
        element(box, 'span', { display: 'flex', alignItems: 'baseline' }),
      ];
      const [change, day] = [element(move, 'span', { fontWeight: '600' }), element(move, 'span', muted)];
      let settings = first;
      let isNarrow = false;
      let state: ChartState;
      let readout: Readout | null = null;
      let base: ReturnType<typeof checkBase> = null;
      let asked: { symbol: string; signal: AbortSignal } | null = null; // for the base that is shown, or on its way
      let wait = () => {}; // for the next question
      let drop = () => {}; // for the end of the base
      let isTold = false; // that `since` has failed

      const show = () => {
        // Also while the question for the next one waits.
        if (base && base.until <= Date.now()) {
          base = null;
        }
        const { locale } = state.language;
        const last = readout?.last;
        // Unseen, the old price keeps its place while bars load, or the row could wrap anew with each of them.
        // It goes when the chart says that there are none.
        const waits = !last && state.status !== 'empty' && state.status !== 'failed' && price.textContent !== '';
        box.style.visibility = waits ? 'hidden' : '';
        if (waits) {
          return;
        }
        setText(name, last ? text('Last') : '');
        setText(price, last?.text ?? '');
        const isStale = readout && !readout.live;
        const late = last ? delayedText(state.info, state.language) : '';
        setText(stale, [isStale ? text('Not live') : '', late].filter(Boolean).join(' · '));
        const difference = last && base ? last.price - base.price : null;
        if (difference === null || !base) {
          return [change, day].forEach((part) => setText(part, ''));
        }
        const sign = difference > 0 ? '+' : difference < 0 ? '−' : '';
        const digits = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
        // Of a price at or below 0 a share says nothing.
        const share =
          base.price > 0
            ? Math.abs(difference / base.price).toLocaleString(locale, { style: 'percent', ...digits })
            : '';
        const amount = `${sign}${main.format(Math.abs(difference))}`;
        setText(change, share && isNarrow ? `${sign}${share}` : `${amount}${share && ` (${sign}${share})`}`);
        change.style.color = difference > 0 ? state.theme.up : difference < 0 ? state.theme.down : '';
        // As on the time axis.
        const look = { day: 'numeric', month: 'short', timeZone: 'UTC', calendar: 'gregory' } as const;
        const written = new Date(base.date).toLocaleDateString(locale, look);
        setText(day, text('since {day}', { day: written }));
      };

      const ask = async (info: Readonly<SymbolInfo>) => {
        wait();
        const { signal } = scope();
        const own = (asked = { symbol: state.symbol, signal });
        const isWanted = () => asked === own && !signal.aborted;
        const askIn = (milliseconds: number) => (wait = systemClock.after(milliseconds, () => void ask(info)));
        try {
          const answer = checkBase(await inTime(CALL_LIMIT, (each) => settings.since!(info, each), signal));
          if (!isWanted()) {
            return;
          }
          base = answer;
          isTold = false;
          drop();
          if (answer && answer.until < Infinity) {
            drop = systemClock.after(answer.until - Date.now(), show);
            askIn(Math.max(answer.until - Date.now(), LEAST_WAIT));
          }
          show();
        } catch (error) {
          if (!isWanted()) {
            return;
          }
          // Nobody knows whether one without an end still counts.
          if (base?.until === Infinity) {
            base = null;
          }
          askIn(LEAST_WAIT);
          show();
          if (isTold) {
            return;
          }
          isTold = true;
          reportError(error);
        }
      };

      // On a phone the day stands below the change, so that all of it has room beside the symbol.
      const unwatch = watchNarrow(box, (narrow) => {
        isNarrow = narrow;
        box.style.alignItems = narrow ? 'center' : 'baseline';
        Object.assign(
          move.style,
          narrow
            ? { flexDirection: 'column', gap: '0', lineHeight: '15px' }
            : { flexDirection: 'row', gap: '6px', lineHeight: 'inherit' },
        );
        show();
      });
      let [wasLive, wasLost] = [false, false];
      watch((next) => {
        state = next;
        const { info, live } = next;
        const isOther = asked !== null && (asked.signal.aborted || asked.symbol !== next.symbol);
        if (isOther) {
          wait();
          asked = base = null;
          isTold = false;
        }
        wasLost ||= wasLive && !live;
        wasLive = live;
        // Again when the prices are live again: a day can have passed since then.
        if (settings.since && info && (!asked || (live && wasLost))) {
          wasLost = false;
          void ask(info);
        }
        show();
      });
      watchReadout((next) => {
        readout = next;
        show();
      });
      let takeOff = addElement(settings.place, box);
      return {
        api: {
          update(changes) {
            const before = settings;
            settings = withOptions(before.options, changes);
            if (settings.place !== before.place) {
              takeOff();
              takeOff = addElement(settings.place, box);
            }
            if (settings.since === before.since) {
              return;
            }
            wait();
            asked = base = null;
            isTold = false;
            if (settings.since && state.info) {
              void ask(state.info);
            }
            show();
          },
        },
        cleanup() {
          wait();
          drop();
          unwatch();
          asked = null;
        },
      };
    },
  };
}
