import { focusedIn } from './controls/element.ts';
import { boxedSearch, type BoxedSearch } from './controls/search/boxed.ts';
import { SearchField, type SearchEvents } from './controls/search/field.ts';
import { readMatches } from './controls/search/matches.ts';
import { pageOpener, type Surface } from './controls/surface.ts';
import type { ChartModule } from './module-types.ts';
import { DEFAULTS, withOptions, type SymbolSearchOptions } from './symbol-search/options.ts';

export type { SymbolMatch } from './controls/search/matches.ts';
export type { ChartModule } from './module-types.ts';
export type { SymbolSearch, SymbolSearchOptions } from './symbol-search/options.ts';

/** `open()` gives the focus to the field, and with an element of your page it opens another one there. */
export interface SymbolSearchApi extends Surface {
  /** What is missing stays as it is, `undefined` puts an option back to its default. `search` has none. */
  update(options: Partial<SymbolSearchOptions>): void;
}

/** A field above the chart that shows its symbol and searches for others. Throws for a wrong option. */
export function symbolSearch(options: SymbolSearchOptions): ChartModule<'symbolSearch', SymbolSearchApi> {
  const initial = withOptions(DEFAULTS, options);
  return {
    name: 'symbolSearch',
    attach(chart) {
      let settings = initial;
      const look = { part: 'symbol-search', name: 'Search symbols' };
      const on: SearchEvents = {
        // Without the `datafeed` that a match can have: two of them would be two entries that load the same symbol.
        read: (answer) => readMatches(answer),
        // The name follows from the state of the chart, so the field never shows what the chart does not.
        pick: ({ symbol }) => chart.update({ symbol }),
        error: chart.reportError,
      };
      const field = new SearchField(chart.text, settings, { ...look, asName: true }, on);
      const openerOf = pageOpener(chart);
      let boxed: BoxedSearch | undefined;
      let back = () => {}; // the focus, to where it was before the page has opened the field
      const isActive = () => field.element.contains(focusedIn(field.element));
      const open = (at?: HTMLElement) => {
        const opener = openerOf(at, { host: field.element, place: () => ({}), focus: () => {} });
        boxed?.close();
        if (opener.host === field.element) {
          if (!isActive()) {
            back = opener.focus;
          }
          return field.focus();
        }
        const make = (leave: SearchEvents['leave']) =>
          new SearchField(chart.text, settings, look, {
            ...on,
            leave,
            pick(match) {
              boxed?.close();
              on.pick(match);
            },
          });
        boxed = boxedSearch(opener, make, () => (boxed = undefined));
        boxed.field.rest('');
      };
      chart.watch(({ info, symbol }) => {
        field.rest(info?.name ?? symbol); // as in the legend
        boxed?.field.rest('');
      });
      const stand = () => (settings.controls ? chart.addElement(settings.place, field.element) : () => {});
      let takeOff = stand();
      return {
        api: {
          get isOpen() {
            return boxed !== undefined || isActive();
          },
          open,
          close() {
            if (boxed) {
              boxed.close();
            } else if (isActive()) {
              back();
            }
          },
          update(changes) {
            const { place, controls } = settings;
            settings = withOptions(settings, changes);
            field.update(settings);
            boxed?.field.update(settings);
            if (settings.place === place && settings.controls === controls) {
              return;
            }
            takeOff();
            takeOff = stand();
          },
        },
        cleanup() {
          boxed?.close();
          field.destroy();
        },
      };
    },
  };
}
