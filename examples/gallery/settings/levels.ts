import type { ChartModule } from '@candlespan/core';

export interface LevelSettings {
  distance: number;
  color: string;
  shown: boolean;
}

/**
 * A module of your own: lines at round prices. Every setting in the table gets a field in the form, a check of what is stored
 * and a way back to its default. You write nothing else for that.
 */
export function roundLevels(): ChartModule<'round-levels', never, LevelSettings> {
  return {
    name: 'round-levels',
    title: 'Round prices',
    settings: {
      shown: { type: 'switch', label: 'Show', default: true },
      distance: { type: 'number', label: 'Distance', default: 1, min: 0.1, max: 100 },
      // The same in all layouts and charts of this trader. Without `home` each layout has its own.
      color: { type: 'color', label: 'Color', default: '#8a7dff', home: 'person' },
    },
    attach({ main, settings, redraw }) {
      settings.watch(redraw);
      main.addLayer({
        order: 'below',
        draw(painter, frame) {
          const { shown, distance, color } = settings.now;
          if (!shown) {
            return;
          }
          const [low, high] = [frame.value(frame.height), frame.value(0)];
          // More lines than anybody can read say nothing.
          if ((high - low) / distance > 100) {
            return;
          }
          for (let price = Math.ceil(low / distance) * distance; price <= high; price += distance) {
            painter.line([0, frame.y(price), frame.width, frame.y(price)], 1, color, 0.7);
          }
        },
      });
    },
  };
}
