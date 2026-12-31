import { sameJson } from '../../json.ts';
import type { Hold, PointerAt } from '../../module-types.ts';
import { timeOf, type Handle } from '../tools/define.ts';
import type { ChartDrawings } from './chart-drawings.ts';
import { dragged, gripAt } from './dragged.ts';
import { aimOf } from './magnet.ts';
import { seriesFor } from './points.ts';

const NOTHING: Hold = { move() {}, release() {}, cancel() {} };

/**
 * A drag of a drawing, or of one of its handles. Nothing is stored before the release. If the drawing has gone since the press, the
 * hold does nothing: a hit has to give one.
 */
export function holdDrawing(drawings: ChartDrawings, key: string, handle: Handle | null, start: PointerAt): Hold {
  const drawing = drawings.find(key);
  const tool = drawing && drawings.toolOf(drawing);
  const isLevel = tool !== undefined && timeOf(tool) === 'none';
  const grip =
    drawing && drawings.scene && gripAt(drawing.points, handle, start, drawings.scene, isLevel, tool?.price === 'none');
  if (!grip) {
    return NOTHING;
  }
  let { points } = drawing;
  const end = () => drawings.show(null);
  return {
    move(at) {
      // Where it has no place it stays as the last move has left it.
      const { scene } = drawings;
      if (!scene) {
        return; // the same ticker is another symbol now
      }
      const series = seriesFor(scene.series, tool!);
      points = dragged(drawing.points, grip, aimOf(at, drawings.hasMagnet), { ...scene, series }) ?? points;
      drawings.show({ ...drawing, points });
    },
    release() {
      const now = drawings.find(key);
      // Another chart of the page can have moved or locked it since the press.
      const isAsBefore = now && !now.locked && sameJson(now.points, drawing.points);
      if (points !== drawing.points && isAsBefore) {
        drawings.change(key, { points });
      }
      end();
    },
    cancel: end,
  };
}
