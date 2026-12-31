import { focusLater } from '../controls/surface.ts';
import { parseInterval } from '../interval.ts';
import { textIn } from '../keyed.ts';
import type { ChartModule } from '../module-types.ts';
import { writeNumber } from '../controls/write-number.ts';
import { percentText } from '../scale/relative.ts';
import type { ChartState } from '../types.ts';
import { ChartDrawings } from './chart/chart-drawings.ts';
import type { Change } from './chart/history.ts';
import { drawingKeys } from './chart/keys.ts';
import { DrawingLayer } from './chart/layer.ts';
import { createSpeech } from './chart/speech.ts';
import { titleOf } from './chart/words.ts';
import { createControls } from './controls.ts';
import { goToDrawing } from './go-to.ts';
import { menuItems } from './menu-items.ts';
import { addMissingNote, addSpokenText } from './notes.ts';
import { withOptions } from './options.ts';
import { createPanels } from './panels.ts';
import { isLonger, readStarts, type DrawingStarts } from './starts.ts';
import { isPoint, readDrawings } from './stored-list.ts';
import { checkInputs, takes, type AnyTool } from './tools/define.ts';
import type { DrawingPoint, DrawingRef, DrawingsApi, DrawingsOptions, NewDrawing, StoredDrawing } from './types.ts';
import { takeUndo } from './undo-key.ts';

/** What a trader has drawn, for all symbols. */
export interface DrawingSettings {
  all: readonly StoredDrawing[];
  /** What new drawings begin with. */
  starts: DrawingStarts;
  /** Whether points take the prices of bars. Only while the page has the magnet on. */
  magnet: boolean;
  /** The tool stays on after a drawing. */
  keep: boolean;
  /** The bar of tools is only a narrow strip. */
  folded: boolean;
  /** The tools with a star, each by its `id`. */
  favorites: readonly { readonly key: string }[];
}

const isOn = (value: unknown): boolean => value === true;
/** Without the entries that a newer version may have stored. */
function readFavorites(value: unknown): DrawingSettings['favorites'] {
  if (!Array.isArray(value)) {
    throw new TypeError('needs a list such as [{ key: "trend-line" }]');
  }
  return value.filter((entry: unknown) => textIn(entry, 'key') !== '');
}
const readMagnet = (value: unknown): boolean => value !== false;

/** Lets a trader draw on the chart. The drawings are saved with what a trader has set, for all charts of that trader. Throws for a wrong option. */
export function drawings<const T extends AnyTool>(
  options: DrawingsOptions<T>,
): ChartModule<'drawings', DrawingsApi<T>, DrawingSettings>;
export function drawings(options: DrawingsOptions): ChartModule<'drawings', DrawingsApi, DrawingSettings> {
  const first = withOptions({}, options);
  // Charts of one page that have this module as the same object show the same drawings.
  const charts = new Set<ChartDrawings>();
  return {
    name: 'drawings',
    title: 'Drawings',
    settings: {
      all: { default: [], read: readDrawings, home: 'person' },
      starts: { default: {}, read: readStarts, home: 'person' },
      magnet: { default: true, read: readMagnet, home: 'person' },
      keep: { default: false, read: isOn, home: 'person' },
      folded: { default: false, read: isOn, home: 'person' },
      favorites: { default: [], read: readFavorites, home: 'person' },
    },
    attach(chart) {
      const { settings, main, reportError } = chart;
      let current = first;
      let state!: ChartState; // `watch` calls at once
      const store = {
        get now() {
          return settings.now.all;
        },
        get isFixed() {
          return settings.fixed.includes('all');
        },
        set: (all: readonly StoredDrawing[]) => settings.set({ all }),
        get starts() {
          return settings.now.starts;
        },
        get setStarts() {
          return settings.fixed.includes('starts') ? null : (starts: DrawingStarts) => settings.set({ starts });
        },
        share(changes: readonly Change[]) {
          for (const other of [...charts]) {
            if (other !== own) {
              other.take(changes);
            }
          }
        },
      };
      const own: ChartDrawings = new ChartDrawings(chart, store, () => ({
        available: current.available,
        magnet: current.magnet && settings.now.magnet,
        keep: settings.now.keep,
      }));
      const panels = createPanels(
        chart,
        own,
        () => state,
        (key) => layer.missing.includes(key),
        () => show(),
      );
      const showControls = createControls(
        chart,
        own,
        panels,
        () => state,
        // A list closes with the chart too.
        () => charts.has(own) && show(),
        () => {
          own.byHand?.finish();
          if (own.chosen) {
            speech.added(...own.chosen);
          }
        },
      );
      const show = () => {
        panels.show();
        showControls(current);
      };
      const words = { text: chart.text, format: main.format };
      const items = (key: string) =>
        menuItems(own, chart.text, key, current.controls ? () => panels.edit(key) : undefined);
      const layer = new DrawingLayer(own, {
        ...words,
        percent: (change) => percentText(change, 2, state.language.locale),
        number: (value, decimals) =>
          writeNumber(decimals === undefined ? value : value.toFixed(decimals), state.language.locale),
        reportError,
        items,
      });
      chart.addMenu({
        items({ area }) {
          const { drawings: all, allHidden: on } = own.state;
          if (area !== 'plot' || !all.length) {
            return null;
          }
          return {
            about: 'view',
            items: [
              {
                key: 'hide-drawings',
                label: chart.text('Hide all drawings'),
                choice: { is: 'toggle', on },
                run: () => own.hideAll(!on),
              },
            ],
          };
        },
        selected() {
          const { chosen } = own;
          return chosen && { title: titleOf(...chosen, words), items: items(chosen[0].key) };
        },
      });
      main.addLayer(layer.below);
      main.addLayer(layer);
      addMissingNote(chart, {
        count: () => layer.missing.length,
        press: () => (current.controls && own.canChange ? () => panels.toggleList(true) : null),
        changed: () => panels.show(),
      });
      const speech = createSpeech(own, { ...words, state: () => state }, addSpokenText(chart));
      chart.watch((next) => {
        state = next;
        own.follow(state);
        show(); // because of the language
      });
      let { opened } = settings;
      settings.watch(() => {
        if (opened !== settings.opened) {
          own.forget();
        }
        ({ opened } = settings);
        own.listChanged();
        show();
      });
      own.watch(show);
      own.opensForm = (key) => current.controls && panels.edit(key);
      const takeKey = drawingKeys(own, () => current.available, speech);
      chart.addKeys((event) => current.keyboard && (takeUndo(own, event) || takeKey(event)));

      const toolOf = (id: string, points?: StoredDrawing['points']): AnyTool => {
        const tool = own.toolOf({ tool: id, ...(points && { points }) });
        if (tool) {
          return tool;
        }
        const wanted = own.toolOf({ tool: id }) ? ` for ${points!.length} points` : '';
        throw new RangeError(
          `drawings: there is no tool "${id}"${wanted}. There are: ${current.available.map((each) => each.id).join(', ')}`,
        );
      };
      const keyOf = (drawing: DrawingRef) => (typeof drawing === 'string' ? drawing : drawing.key);
      const wanted = (ref: DrawingRef): StoredDrawing => {
        const key = keyOf(ref);
        const drawing = own.find(key);
        if (drawing) {
          return drawing;
        }
        throw new RangeError(`drawings: there is no drawing "${key}"`);
      };
      const pointsFor = (tool: AnyTool, points: readonly Partial<DrawingPoint>[]): readonly DrawingPoint[] => {
        const all = points.map(({ time, price, interval: at = state.interval, part }) => ({
          time: time!,
          price: price!,
          interval: at,
          ...(part !== undefined && { part }),
        }));
        if (takes(tool, all.length) && all.every(isPoint)) {
          return all;
        }
        const count = tool.maxPoints === undefined ? tool.points : `${tool.points} to ${tool.maxPoints}`;
        throw new RangeError(`drawings: "${tool.id}" needs ${count} points, each with a time, a price and an interval`);
      };
      const api: DrawingsApi = {
        get now() {
          return own.state;
        },
        list: Object.freeze({
          get isOpen() {
            return panels.isListOpen;
          },
          open: () => panels.toggleList(true, focusLater(chart)),
          close: () => panels.toggleList(false),
        }),
        watch: (listener) => own.watch(listener),
        use: (tool) => own.pick(tool === null ? null : toolOf(tool)),
        finish: () => own.byHand?.finish(),
        select: (drawing) => own.select(drawing === null ? null : wanted(drawing).key),
        goTo: (drawing) => goToDrawing(chart, own, wanted(drawing).key),
        add(drawing: NewDrawing) {
          const {
            tool: id,
            points,
            inputs = {},
          } = drawing as { tool: string; points: readonly Partial<DrawingPoint>[]; inputs?: object };
          const tool = toolOf(id);
          return own.add(tool, pointsFor(tool, points), {
            inputs: checkInputs(tool, inputs as Readonly<Record<string, unknown>>),
          });
        },
        change(drawing, { points, inputs, locked, hidden, from, upTo }) {
          const { key, tool: id, points: stored, ...before } = wanted(drawing);
          const tool = toolOf(id, stored);
          if (inputs) {
            checkInputs(tool, inputs);
          }
          for (const limit of [from, upTo]) {
            if (limit) {
              parseInterval(limit);
            }
          }
          if (
            (from || upTo) &&
            isLonger(from === undefined ? before.from : from, upTo === undefined ? before.upTo : upTo)
          ) {
            throw new RangeError('drawings: "from" is longer than "upTo", so it would be seen on no interval');
          }
          own.change(key, { points: points && pointsFor(tool, points), inputs, locked, hidden, from, upTo });
        },
        keepPrices: (drawing) => own.keepPrices(wanted(drawing).key),
        useAsDefault(drawing) {
          const { key, tool, points } = wanted(drawing);
          toolOf(tool, points);
          own.useAsStart(key);
        },
        copy(drawing) {
          const { key, tool, points } = wanted(drawing);
          toolOf(tool, points);
          return own.copy(key)!;
        },
        toFront: (drawing) => own.moveTo('front', wanted(drawing).key),
        toBack: (drawing) => own.moveTo('back', wanted(drawing).key),
        remove: (drawing) => own.remove(keyOf(drawing)),
        removeAll: () => own.removeAll(),
        lockAll: (isOn) => own.lockAll(isOn),
        hideAll: (isOn) => own.hideAll(isOn),
        edit(drawing) {
          if (drawing === null) {
            return panels.edit(null);
          }
          const { key, tool, points } = wanted(drawing);
          toolOf(tool, points);
          panels.edit(key);
        },
        undo: () => own.go('undo'),
        redo: () => own.go('redo'),
        update(changes) {
          current = withOptions(current, changes);
          const tool = own.byHand?.tool;
          // Also for another one with its id: the points that are set would not fit it.
          const next = tool && own.toolOf({ tool: tool.id });
          if (tool?.points !== next?.points || tool?.maxPoints !== next?.maxPoints) {
            own.pick(null);
          }
          own.listChanged();
          show();
        },
      };
      charts.add(own);
      return {
        api,
        cleanup() {
          charts.delete(own);
          speech.end();
        },
      };
    },
  };
}
