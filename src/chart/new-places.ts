import type { OwnPlaceRules, Places, PlacesChart } from '../place-rules.ts';
import { canScale, priceMargin, type ChartConfig } from './config.ts';

/** Made with the first call of a module: a chart without one does not have it. */
export function newPlaces(
  rules: OwnPlaceRules,
  options: () => ChartConfig,
  chart: Pick<PlacesChart, 'viewState' | 'redraw'>,
): Places {
  return rules.create({
    ...chart,
    limits: () => options().view,
    margin: () => (canScale(options()) ? priceMargin(options()) : null),
  });
}
