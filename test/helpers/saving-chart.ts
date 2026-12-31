import { SaveReports } from '../../src/chart/save-reports.ts';
import { readSaved } from '../../src/chart/saved-text.ts';
import type { AttachedSettings } from '../../src/host/attached-settings.ts';
import { KeptSettings } from '../../src/host/kept-settings.ts';
import type { SavedChart } from '../../src/module-apis.ts';
import type { AnyModule } from '../../src/module-types.ts';
import type { ChartError, ChartOptions } from '../../src/types.ts';

interface SavingChart {
  readonly saved: SavedChart;
  settings(module: string): AttachedSettings;
  open(saved: unknown): void;
  destroy(): void;
  readonly errors: ChartError[];
}

/** What a chart does with a text, without a picture: `readSaved`, `KeptSettings` and `SaveReports`, joined as in ChartView. */
export function savingChart({
  saved,
  onSave,
  modules,
}: {
  saved?: unknown;
  onSave?: ChartOptions['onSave'];
  modules: readonly AnyModule[]; // only their `name` and `settings` count
}): SavingChart {
  const errors: ChartError[] = [];
  const read = (saved: unknown) => readSaved(saved, (error) => errors.push(error));
  const start = read(saved);
  const saves = new SaveReports(
    { saved: () => kept.saved, onSave: () => onSave, failed: (error) => errors.push(error), untold() {} },
    start,
  );
  const kept = new KeptSettings(start, saves);
  const attached = new Map(
    modules.map(({ name, settings }) => [name, kept.open(name, settings, (error) => errors.push(error as ChartError))]),
  );
  saves.start();
  return {
    errors,
    get saved() {
      return kept.saved;
    },
    settings: (module) => attached.get(module)!,
    open(saved) {
      const tell = kept.replace(read(saved));
      saves.opened();
      tell();
    },
    destroy() {
      for (const each of attached.values()) {
        kept.close(each);
      }
      saves.close();
    },
  };
}
