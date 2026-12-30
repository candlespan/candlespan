import { attachAlerts } from './alerts/attach.ts';
import { readOptions } from './alerts/options.ts';
import type { AlertOptions, AlertsApi } from './alerts/types.ts';
import { systemClock } from './clock.ts';
import { canPaint } from './controls/contrast.ts';
import type { ChartModule } from './module-types.ts';

export type * from './alerts/types.ts';
export type { ChartModule } from './module-types.ts';

/** How wide a text is. The canvas is made with the first one. */
function measuring(): (text: string, font: string) => number {
  let context: CanvasRenderingContext2D | undefined;
  return (text, font) => {
    context ??= document.createElement('canvas').getContext('2d')!;
    context.font = font;
    return context.measureText(text).width;
  };
}

/** The price alerts of a trader: lines with a bell on the chart, their list, and the form of each. Throws a `TypeError` for a wrong option. */
export function alerts(options: AlertOptions = {}): ChartModule<'alerts', AlertsApi> {
  const initial = readOptions({}, options);
  return {
    name: 'alerts',
    title: 'Alerts',
    attach: (chart) =>
      attachAlerts(chart, initial, { clock: systemClock, wall: Date.now, canPaint, measure: measuring() }),
  };
}
