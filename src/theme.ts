import type { ChartModule } from './module-types.ts';
import type { Theme } from './types.ts';

export type { ChartModule } from './module-types.ts';
export { dark, light } from './theme/ledger.ts';
export { themes, type ThemesApi, type ThemesOptions } from './theme/themes.ts';
export type { Theme } from './types.ts';

/** Colors for up and down on top of a theme, as in `theme({ ...light, ...greenRed.light })`. */
export const greenRed = Object.freeze({
  dark: Object.freeze({ up: '#3cc492', down: '#f0697a' }),
  light: Object.freeze({ up: '#087a59', down: '#c42c3f' }),
});

/** Gives a chart this look. Of several themes in the list the last one counts. */
export function theme(theme: Theme): ChartModule {
  // Such as the function itself in the list, which would load it.
  if (typeof theme !== 'object' || theme === null) {
    throw new TypeError('theme: has to be an object, as in theme(light)');
  }
  return { name: 'theme', attach: ({ setTheme }) => setTheme(theme) };
}
