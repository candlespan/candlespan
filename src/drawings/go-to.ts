import type { ModuleChart } from '../module-types.ts';
import { places } from '../places.ts';
import type { ChartDrawings } from './chart/chart-drawings.ts';
import { standsAt } from './chart/points.ts';
import { timeOf } from './tools/define.ts';

/** Pages of older bars that one drawing may cost. */
const PAGES = 20;

/** Brings a drawing into the plot, with its prices. Of one that is longer than the plot can be it shows the end. */
export async function goToDrawing(
  { show }: Pick<ModuleChart, 'show'>,
  drawings: ChartDrawings,
  key: string,
): Promise<boolean> {
  const drawing = drawings.find(key);
  const tool = drawing && drawings.toolOf(drawing);
  const { scene } = drawings;
  if (!tool || !scene) {
    return false;
  }
  const prices = drawing.points.map(({ price }) => price);
  const height = tool.price === 'none' ? {} : { low: Math.min(...prices), high: Math.max(...prices) };
  if (timeOf(tool) === 'none') {
    return show(places, height);
  }
  const times = drawing.points.flatMap((point) => {
    // Of another interval: the bar that it stands at here, or the two that it is between. Before the first bar nobody can tell.
    const at = standsAt(point, scene.places, scene.series);
    return at
      ? [Math.floor(at.index), Math.ceil(at.index)].map((index) => scene.places.timeOf(index) ?? point.time)
      : [point.time];
  });
  const [from, to] = [Math.min(...times), Math.max(...times)];
  if (await show(places, { from, to, ...height, pages: PAGES })) {
    return true;
  }
  return scene.frame.bars[0]!.time <= from && show(places, { from: to, ...height });
}
