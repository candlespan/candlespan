import { focusedIn } from './controls/element.ts';
import { markOpen } from './controls/open-mark.ts';
import { pageButton } from './controls/page-button.ts';
import { beforeOpen } from './controls/surface.ts';
import { addLine } from './market-info/line.ts';
import { createMarket } from './market-info/market.ts';
import { clockOf, settingsWith, type LiveOptions } from './market-info/options.ts';
import { createPanel } from './market-info/panel.ts';
import type { MarketInfoApi, MarketInfoOptions } from './market-info/types.ts';
import { lineOf, type Words } from './market-info/words.ts';
import type { ChartModule } from './module-types.ts';
import { browserPageLife } from './page-life.ts';
import type { ChartState } from './types.ts';

export type * from './market-info/types.ts';
export type { ChartModule } from './module-types.ts';

const INFO = 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 11.5v4.5M12 8v.01'; // drawn in a square of 24

/**
 * Whether a market is open, when that changes, its hours and what else you know about it: a line on the chart as long as it is not
 * certainly open, and a panel beside the chart. Throws a `TypeError` for a wrong option.
 */
export function marketInfo(options: MarketInfoOptions): ChartModule<'marketInfo', MarketInfoApi> {
  const { clock: _, ...first } = options;
  const clock = clockOf(options);
  const initial = settingsWith({}, first);
  return {
    name: 'marketInfo',
    attach(chart) {
      const { addElement, reportError, text } = chart;
      let wanted: Partial<LiveOptions> = first;
      let settings = initial;
      let state!: ChartState;
      let takeOff: (() => void) | undefined; // while the panel is open
      let back: (() => void) | undefined; // what gets the focus when it closes. Undefined: our button, or the chart
      const listeners = new Set<() => void>();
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

      const line = addLine(chart);
      const button = pageButton(chart, () => (takeOff ? hide() : show()));
      const panel = createPanel(
        () => hide(),
        () => market.refresh(),
      );
      const clocks = () => {
        const zone = market.now.timezone ?? 'UTC';
        return { now: market.time(), zone, own: Intl.DateTimeFormat().resolvedOptions().timeZone || zone };
      };
      const draw = () => {
        const { now, times } = market;
        const words: Words = { text, locale: state.language.locale };
        drawButton();
        line.show(
          settings.notice ? lineOf(now.state, market.isSlow, clocks(), words) : null,
          settings.notice ? now.state : null,
          now.symbolId,
          words,
        );
        if (!takeOff) {
          return;
        }
        const { info } = state;
        panel.show({
          name: info?.name ?? state.symbol,
          tickSize: info?.tickSize ?? null,
          currency: info?.currency,
          now,
          times,
          clocks: clocks(),
          settings,
          words,
        });
      };
      const drawButton = () => {
        const look = { iconOnly: false, place: 'end', look: 'quiet', disabled: false } as const;
        const { now, isSlow } = market;
        const note = lineOf(now.state, isSlow, clocks(), { text, locale: state.language.locale }) ?? undefined;
        button.show(settings.controls ? { label: text('Info'), icon: INFO, ...look } : null, {
          open: takeOff !== undefined,
          note,
        });
        button.element.setAttribute('aria-label', text('Market info'));
      };
      const market = createMarket(
        { clock, life: browserPageLife(clock, () => clock.now()), report: reportError },
        (isNew) => {
          draw();
          if (isNew) {
            tell();
          }
        },
      );
      const look = () =>
        market.show(state, {
          source: settings.source,
          again: settings.again,
          isAnyLink: settings.onLink !== undefined,
        });

      const show = (focus?: () => void) => {
        if (takeOff) {
          return;
        }
        back = focus;
        markOpen(panel.element);
        takeOff = addElement(settings.place, panel.element);
        draw();
        drawButton();
        panel.focus();
        tell();
      };
      const hide = () => {
        if (!takeOff) {
          return;
        }
        const off = takeOff;
        takeOff = undefined;
        // Before the panel goes: then the chart would have it.
        if (panel.element.contains(focusedIn(panel.element))) {
          if (back) {
            back();
          } else if (settings.controls) {
            button.element.focus({ preventScroll: true });
          }
        }
        off();
        drawButton();
        tell();
      };

      let language: unknown;
      chart.watch((next) => {
        state = next;
        if (language !== next.language) {
          language = next.language;
          drawButton();
        }
        look();
      });

      return {
        api: {
          get now() {
            return market.now;
          },
          watch(listener) {
            const own = () => listener();
            listeners.add(own);
            own();
            return () => void listeners.delete(own);
          },
          get isOpen() {
            return takeOff !== undefined;
          },
          open: (at) => takeOff || show(beforeOpen(chart, at)),
          close: hide,
          reload: market.refresh,
          update(changes) {
            const before = settings;
            settings = settingsWith(wanted, changes);
            wanted = { ...wanted, ...changes };
            if (takeOff && settings.place !== before.place) {
              takeOff();
              takeOff = addElement(settings.place, panel.element);
            }
            drawButton();
            look();
          },
        },
        cleanup() {
          takeOff = undefined;
          listeners.clear();
          market.end();
        },
      };
    },
  };
}
