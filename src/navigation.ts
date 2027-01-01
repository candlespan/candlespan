import { button, hasTouch, nameButton } from './controls/button.ts';
import { icon } from './controls/icons.ts';
import { isPlace, noPlace, type ControlPlace } from './controls/place.ts';
import { pageOpener, type Surface } from './controls/surface.ts';
import { isCalendarInterval } from './interval.ts';
import { withChanges } from './known-options.ts';
import type { ChartModule } from './module-types.ts';
import { dateButton, type Days } from './navigation/date-button.ts';
import { places } from './places.ts';
import { toZoned } from './scale/time-zone.ts';
import { countFirst } from './time/count.ts';
import { weekFromSunday } from './time/hours.ts';
import { hasEnded } from './time/periods.ts';
import { barTimeOf, checkTime, dateOf, dayOf, timeTravel } from './time-travel.ts';
import type { ChartState } from './types.ts';

export type { ChartModule } from './module-types.ts';

export interface NavigationOptions {
  /** `false`: no button "Go to a date". Default true. */
  readonly controls?: boolean | undefined;
  /** Where that button stands: 'top', 'end' or an element of the page. Default 'end'. */
  readonly place?: ControlPlace | undefined;
  /** `false`: no button in the plot that leads back to the latest bar. Default true. */
  readonly latest?: boolean | undefined;
}

/** `open()` shows the calendar that goes to a date. */
export interface NavigationApi extends Surface {
  /**
   * Brings a day like '2026-03-12', as the exchange counts it, or a time in Unix milliseconds into the plot. It loads older bars
   * for it. False: the bars do not reach back so far, which the chart then says, or somebody has moved the chart meanwhile.
   */
  goTo(day: string | number): Promise<boolean>;
  /** Back to the latest bar, as the key End. */
  latest(): Promise<boolean>;
  /** What is missing stays as it is, `undefined` puts an option back to its default. */
  update(changes: Partial<NavigationOptions>): void;
}

/** So long the mark stays at the bar, in milliseconds. */
const SEEN = 3000;

const FIRST_DAY = '1900-01-01';
const LATEST = 'M4.5 3.5 9 8l-4.5 4.5M11.5 3.5v9';
const GAP = 8;

function withOptions(current: Partial<NavigationOptions>, changes: Partial<NavigationOptions>) {
  const options = withChanges<NavigationOptions>('navigation', ['controls', 'place', 'latest'], current, changes);
  const { controls = true, place = 'end', latest = true } = options;
  if (typeof controls !== 'boolean') {
    throw new TypeError(`navigation: "controls" must be a boolean, got ${typeof controls}`);
  }
  if (!isPlace(place)) {
    throw new TypeError(`navigation: ${noPlace(place)}`);
  }
  if (typeof latest !== 'boolean') {
    throw new TypeError(`navigation: "latest" must be a boolean, got ${typeof latest}`);
  }
  return { options, controls, place, latest };
}

/**
 * Ways through the time of a chart: a button that goes to a date, and one that comes in the plot while the latest bar is out
 * of it. Throws a `TypeError` for a wrong option.
 */
export function navigation(options: NavigationOptions = {}): ChartModule<'navigation', NavigationApi> {
  const first = withOptions({}, options);
  return {
    name: 'navigation',
    attach(chart) {
      const { main, text, redraw } = chart;
      let settings = first;
      let state!: ChartState;
      let lastSeen: number | undefined; // time of the last bar in the plot
      let mark: { readonly time: number; readonly text: string } | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined; // until the mark goes
      const travel = timeTravel(chart, places);

      main.addLayer({
        draw(painter, { bars, to, x, height, theme }) {
          lastSeen = bars[to]?.time;
          if (!mark) {
            return;
          }
          const fromSunday = weekFromSunday(state.info?.hours);
          const index = countFirst(bars.length, (i) => hasEnded(bars, i, mark!.time, state.interval, fromSunday));
          if (index === bars.length) {
            return;
          }
          const at = x(index);
          painter.line([at, 0, at, height], 1, theme.crosshair);
          painter.text(at + 6, height - 14, mark.text, { color: theme.text, background: theme.background });
        },
      });

      const goTo = async (day: string | number): Promise<boolean> => {
        checkTime('goTo', day);
        mark = null;
        const isShown = await travel.go(day);
        if (!isShown) {
          return false;
        }
        const own = (mark = { time: barTimeOf(day, state), text: dateOf(day, state) });
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (mark !== own) {
            return;
          }
          mark = null;
          redraw();
        }, SEEN);
        redraw();
        return true;
      };
      const toLatest = () => {
        travel.stop();
        return chart.show(places, 'latest');
      };

      const days = (): Days | null => {
        const { oldest } = travel;
        if (!state.info || !oldest) {
          return null;
        }
        const {
          info: { timezone },
          interval,
          language: { locale },
        } = state;
        const dayAt = (time: number) => dayOf(isCalendarInterval(interval) ? time : toZoned(time, timezone));
        const max = dayOf(toZoned(Date.now(), timezone));
        const start = lastSeen === undefined ? max : dayAt(lastSeen);
        return {
          start: start < max ? start : max,
          min: oldest.isComplete ? dayAt(oldest.time) : FIRST_DAY,
          max,
          locale,
        };
      };
      const picker = dateButton(text, days, (day) => void goTo(day));
      const openerOf = pageOpener(chart);
      let takeOff = () => {};
      const placePicker = () => {
        picker.close();
        takeOff();
        const { controls, place } = settings;
        takeOff = controls ? chart.addElement(place, picker.element) : () => {};
      };

      const back = button(null, { 'data-part': 'latest' }, { border: 'surface-edge', fill: 'surface' });
      icon(back, LATEST, { pointerEvents: 'none' });
      const size = hasTouch() ? 44 : 32;
      Object.assign(back.style, { width: `${size}px`, minHeight: `${size}px`, height: `${size}px`, padding: '0' });
      back.addEventListener('click', () => void toLatest());
      main.addElement(back, ({ bars, to, width, height }) =>
        settings.latest && to < bars.length - 1 && width > 3 * size
          ? { x: width - size - GAP, y: height - size - GAP }
          : null,
      );

      let [language, of]: unknown[] = [];
      placePicker();
      chart.watch((next) => {
        state = next;
        if (language !== next.language) {
          language = next.language;
          picker.draw();
          nameButton(back, text('Back to the latest bar'));
        }
        const now = `${next.symbol} ${next.interval}`;
        if (of !== undefined && of !== now) {
          // What is marked is about the bars of before.
          lastSeen = undefined;
          mark = null;
          picker.close();
        }
        of = now;
      });

      return {
        api: {
          goTo,
          latest: toLatest,
          get isOpen() {
            return picker.isOpen;
          },
          open: (at) => picker.open(openerOf(at, picker.opener)),
          close: () => picker.close(),
          update(changes) {
            const { controls, place } = settings;
            settings = withOptions(settings.options, changes);
            if (settings.controls !== controls || settings.place !== place) {
              placePicker();
            }
            redraw();
          },
        },
        cleanup() {
          picker.close();
          clearTimeout(timer);
          travel.end();
        },
      };
    },
  };
}
