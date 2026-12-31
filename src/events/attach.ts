import type { Clock } from '../clock.ts';
import { hasTouch } from '../controls/button.ts';
import { endPress } from '../controls/meant.ts';
import { pageButton } from '../controls/page-button.ts';
import { hitList } from '../hit-list.ts';
import type { ContextItem, ModuleChart } from '../module-types.ts';
import { settingsApi } from '../settings-api.ts';
import type { ChartState } from '../types.ts';
import { askPage } from './content.ts';
import { eventsDialog } from './dialog.ts';
import { Feeds } from './feeds.ts';
import { membersOf, type Placed } from './groups.ts';
import { signHover } from './hover.ts';
import { EventLayer } from './layer.ts';
import { createLooks } from './looks.ts';
import { EventModel } from './model.ts';
import { checkColors, readOptions, type AnyOptions } from './options.ts';
import type { Drawn } from './paint.ts';
import type { Scene } from './scene.ts';
import { visibility } from './settings.ts';
import type { EventsApi, EventSettings } from './types.ts';
import { countDetail, countTitle, noteOf, timeOf, titleOf, type Words } from './words.ts';

const FLAG = 'M6 20V4.5h11.5l-3 4 3 4H6'; // drawn in a square of 24

interface Outside {
  /** For waiting. It does not know the date. */
  readonly clock: Clock;
  /** Unix milliseconds. */
  readonly today: () => number;
  canPaint(css: string): boolean;
}

/** Puts the parts together for one chart. */
export function attachEvents(
  chart: ModuleChart<EventSettings<string>>,
  initial: ReturnType<typeof readOptions>,
  { clock, today, canPaint }: Outside,
) {
  let { given, options } = initial;
  checkColors(options);
  const { main, redraw, notice, reportError, text } = chart;
  let state!: ChartState;
  let hasLeft = false;
  const model = new EventModel();
  const feeds: Feeds = new Feeds({ chart, clock, today, changed: () => show() });
  const visible = visibility(chart.settings, options.available);
  const looks = createLooks(chart, () => options.looks, canPaint);

  const words = (): Words => ({
    text,
    locale: state.language.locale,
    timezone: state.timezone ?? 'UTC',
    tickSize: state.info?.tickSize ?? 0.01,
  });
  const canHide = () => !visible.fixed.includes('hidden');
  const hide = (hidden: readonly string[]) => {
    if (canHide()) {
      visible.set({ hidden });
    }
  };
  const hasNoRoom = ({ event }: Placed) => layer.drawn.some(({ sign }) => sign.hasNoRoom && sign.first.event === event);

  const scene = (): Scene => {
    const { index } = layer.follow();
    const { state: known, isLost, isWithoutComing } = feeds.now;
    return {
      index,
      bars: layer.bars,
      available: options.available,
      hidden: visible.now.hidden,
      isFixed: !canHide(),
      feed: { state: state.status === 'loading' ? 'waiting' : known, isLost, isWithoutComing },
      symbol: state.info?.name ?? state.symbol,
      now: today(),
      words: words(),
      looks,
      colors: layer.colors,
      hasNoRoom,
    };
  };
  const dialog = eventsDialog({
    chart,
    scene,
    hide,
    popup: () => options.popup,
    retry: () => feeds.reload(),
    pick: (id) => choose(id),
    toggled: () => drawButton(),
  });
  const find = (id: string) => layer.follow().index.all.find(({ event }) => event.id === id)?.event;
  /** By any way. The page is asked first, and once. */
  const choose = (id: string) => {
    const event = find(id);
    if (event && options.onPress) {
      const { isOpen, group } = dialog;
      // The page can open something of its own, and that needs the focus.
      dialog.close();
      const isTaken = askPage(options.onPress, event, reportError);
      // It can have closed the chart, or have given other events.
      if (isTaken || hasLeft || !find(id)) {
        return;
      }
      if (isOpen) {
        dialog.openList(group ?? undefined);
      }
    }
    if (event) {
      dialog.openEvent(id);
    }
  };
  const button = pageButton(chart, () => dialog.openList(undefined, button.element));
  const drawButton = () => {
    const look = { iconOnly: false, place: 'end', look: 'quiet', disabled: false } as const;
    button.show(options.controls ? { label: text('Events'), icon: FLAG, ...look } : null, { open: dialog.isOpen });
  };

  const titleOfSign = ({ sign: { counts, first } }: Drawn) =>
    counts.total > 1 ? countTitle(counts, words(), looks) : (looks.words(first.event) ?? titleOf(first.event, words()));
  const openSign = ({ sign }: Drawn) => {
    const ids = membersOf(sign, model.index).map(({ event }) => event.id);
    if (ids.length > 1) {
      dialog.openList(ids);
    } else if (ids.length) {
      choose(ids[0]!);
    }
    // The click of this tap would go to what now is under the finger, and take the focus.
    endPress();
  };
  const hover = signHover({
    chart,
    drawn: () => layer.drawn,
    lines(drawn) {
      const { counts, first, hasNoRoom } = drawn.sign;
      const own = words();
      const more =
        counts.total > 1
          ? [countDetail(counts, own, looks)]
          : [timeOf(first.event, own), noteOf(first, own, today(), hasNoRoom)];
      return [titleOfSign(drawn), ...more.filter((line) => line !== null)];
    },
  });
  const layer: EventLayer = new EventLayer({
    model,
    feeds,
    looks,
    actions: {
      guarded: hitList,
      icon: FLAG,
      title: titleOfSign,
      press: openSign,
      items(drawn): readonly ContextItem[] {
        const { kinds } = drawn.sign.counts;
        const each = (kind: string) => ({
          key: `hide ${kind}`,
          label: text('Hide {name}', { name: looks.label(kind) }),
          run: () => hide([...visible.now.hidden, kind]),
        });
        return [
          { key: 'open', label: text('Open'), run: () => openSign(drawn) },
          ...(canHide() ? kinds.map(each) : []),
        ];
      },
    },
    hover: hover.at,
    hasFinger: hasTouch,
    // Not in the middle of a frame.
    moved: () => void (dialog.isOpen && queueMicrotask(dialog.refresh)),
  });

  const show = () => {
    const { state: known, isSlow } = feeds.now;
    notice(known === 'failed' ? text('Events unavailable') : isSlow ? text('Loading events') : null);
    dialog.refresh();
    redraw();
  };
  /** `isGiven`: the page has named the source. */
  const setSource = (isGiven: boolean) => {
    feeds.setSource(options.source, options.available, isGiven);
    show();
  };
  chart.watch((next) => {
    const isOther = state && state.symbol !== next.symbol;
    state = next;
    if (isOther) {
      dialog.close();
    }
    feeds.setState(next);
    drawButton();
    show();
  });
  setSource(true);
  visible.watch(() => {
    model.setKinds(options.available, visible.now.hidden);
    show();
  });
  main.addLayer(layer);
  chart.addMenu({
    items: ({ area }) =>
      area === 'plot' && options.controls
        ? { about: 'view', items: [{ key: 'events', label: text('Events'), icon: FLAG, run: () => dialog.openList() }] }
        : null,
  });

  const { now: _, from: __, ...settings } = settingsApi({ settings: visible, reportError });
  const api: Omit<EventsApi<string>, 'update'> & { update(changes: AnyOptions): void } = {
    ...settings,
    get now() {
      return visible.now;
    },
    get from() {
      return visible.from;
    },
    get isOpen() {
      return dialog.isOpen;
    },
    open: (at) => dialog.isOpen || dialog.openList(undefined, at),
    close: dialog.close,
    reload: () => feeds.reload(),
    update(changes) {
      const next = readOptions(given, changes, initial.options.available);
      checkColors(next.options);
      ({ given, options } = next);
      visible.setAvailable(options.available);
      model.setKinds(options.available, visible.now.hidden);
      if ('hidden' in changes) {
        visible.setDefaults({ hidden: options.hidden });
      }
      drawButton();
      setSource('source' in changes);
    },
  };
  return {
    api,
    cleanup() {
      hasLeft = true;
      hover.end();
      dialog.leave();
      feeds.end();
    },
  };
}
