import type { OptionsOver } from '../module-types.ts';
import type { Theme } from '../types.ts';
import type { Settings } from './settings.ts';

/** What the page has, for `watchOptions`. */
export type PageOptions = OptionsOver & { readonly theme: Theme };

/** `theme` is without the colors of the trader. */
export function pageOptions(
  { grid, legend, timezone }: Pick<Settings, 'grid' | 'legend' | 'timezone'>,
  theme: Theme,
): PageOptions {
  return Object.freeze({
    grid: grid && (grid.vertical || grid.horizontal),
    prices: legend && legend.prices,
    modules: legend && legend.modules,
    up: theme.up,
    down: theme.down,
    theme,
    ...(timezone !== undefined && { timezone }),
  });
}

function layeredGrid(page: Settings['grid'], on: boolean): Settings['grid'] {
  if (!on) {
    return false;
  }
  return page && (page.vertical || page.horizontal) ? page : { vertical: true, horizontal: true };
}

const NO_LEGEND = { symbol: false, time: false, prices: false, modules: false, background: 0 };

function layeredLegend(page: Settings['legend'], { prices, modules }: OptionsOver): Settings['legend'] {
  if (!page && !prices && !modules) {
    return page;
  }
  const legend = page || NO_LEGEND;
  return { ...legend, prices: prices ?? legend.prices, modules: modules ?? legend.modules };
}

/** The options that the chart is drawn with. `page` itself if nothing is over it. */
export function layered(page: Settings, over: OptionsOver | null): Settings {
  if (!over) {
    return page;
  }
  const { grid, prices, modules, timezone } = over;
  const changes = {
    ...(grid !== undefined && { grid: layeredGrid(page.grid, grid) }),
    ...((prices ?? modules) !== undefined && { legend: layeredLegend(page.legend, over) }),
    ...(timezone !== undefined && { timezone: timezone === 'exchange' ? undefined : timezone }),
  };
  return Object.keys(changes).length ? { ...page, ...changes } : page;
}

/**
 * `theme` with the two colors of the trader, and `theme` itself without them. `destructive`: what the controls have for an
 * error without them. By default that is made of `down`, and an error has to stay red.
 */
export function coloredTheme(theme: Theme, over: OptionsOver | null, destructive: string): Theme {
  const { up = theme.up, down = theme.down } = over ?? {};
  if (up === theme.up && down === theme.down) {
    return theme;
  }
  return Object.freeze({
    ...theme,
    up,
    down,
    controls: Object.freeze({ ...theme.controls, destructive: theme.controls?.destructive ?? destructive }),
  });
}
