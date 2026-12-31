import type { ModuleChart } from '../module-types.ts';
import { places } from '../places.ts';
import type { ChartDrawings } from './chart/chart-drawings.ts';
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
  const times = drawing.points.map(({ time, interval }) => {
    // Of another interval: the bar that it stands at here. Before the first bar nobody can tell.
    const at = scene.places.indexOf(time, interval);
    return (at && scene.places.timeOf(at.index)) ?? time;
  });
  const [from, to] = [Math.min(...times), Math.max(...times)];
  if (await show(places, { from, to, ...height, pages: PAGES })) {
    return true;
  }
  return scene.frame.bars[0]!.time <= from && show(places, { from: to, ...height });
}
