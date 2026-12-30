import type { Theme } from './types.ts';

/** The look of a chart without a theme. Frozen, because all charts of a page share it. */
export const dark: Theme = Object.freeze({
  background: '#101114',
  grid: '#22232a',
  text: '#f1f1f5',
  up: '#75bbff',
  down: '#f9b851',
  crosshair: '#a9abb8',
  fontFamily: 'system-ui, sans-serif',
  controls: Object.freeze({
    ring: '#b4a1ff',
    destructive: '#f0697a',
    glass: Object.freeze({ opacity: 0.42, blur: 11 }),
  }),
});
