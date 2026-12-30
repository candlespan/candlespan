import { resolveTheme } from '../render/theme.ts';
import type { Theme } from '../types.ts';
import { resolveLook } from './config.ts';

/** Throws for a theme that no chart can have. */
export function checkTheme(theme: Theme): void {
  resolveTheme(theme);
  resolveLook({}, theme.defaults);
}
