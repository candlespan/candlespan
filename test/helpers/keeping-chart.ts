import { SaveReports } from '../../src/chart/save-reports.ts';
import { wholeOf } from '../../src/chart/whole.ts';
import type { Saved } from '../../src/host/kept-settings.ts';
import type { SavedChart } from '../../src/module-apis.ts';
import type { FakeChart } from './fake-module.ts';

/** Lets the modules of a made-up chart keep what a trader sets, as a real chart does: with our reports of what is saved. */
export function keepIn(chart: FakeChart): void {
  const { kept } = chart.host;
  const own = {
    get saved() {
      return kept.saved as SavedChart;
    },
    open(saved: SavedChart) {
      const tell = kept.replace(JSON.parse(JSON.stringify(saved)) as Saved);
      reports.opened();
      tell();
    },
  };
  const reports = new SaveReports(
    { saved: () => own.saved, onSave: () => undefined, failed: (error) => void chart.errors.push(error), untold() {} },
    own.saved,
  );
  reports.start();
  const told = kept.told.bind(kept);
  kept.told = () => {
    told();
    reports.changed();
  };
  const { saving } = wholeOf(chart.reports, own, reports);
  Object.defineProperties(chart.whole.saving, Object.getOwnPropertyDescriptors(saving));
}
