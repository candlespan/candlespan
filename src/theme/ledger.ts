import type { Theme } from '../types.ts';

export { dark } from '../default-theme.ts';

export const light: Theme = Object.freeze({
  background: '#ffffff',
  grid: '#ebebef',
  text: '#1a1b22',
  up: '#175bb6',
  down: '#995300',
  crosshair: '#606270',
  fontFamily: 'system-ui, sans-serif',
  controls: Object.freeze({
    ring: '#5949cb',
    destructive: '#c42c3f',
    glass: Object.freeze({ opacity: 0.48, blur: 11 }),
  }),
});
