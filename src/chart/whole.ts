import type { SavedChart } from '../module-apis.ts';
import type { WholeChart } from '../module-types.ts';
import type { PageReports } from './page-reports.ts';
import type { SaveReports } from './save-reports.ts';

/** What a module can do with a chart as a whole. */
export interface HostedWhole extends Pick<WholeChart, 'isTelling' | 'hold'> {
  /** See `PageReports.tell`. */
  afterHold: PageReports['tell'];
  readonly saving: Omit<WholeChart['saving'], 'watch'> & Pick<SaveReports, 'keep'>;
}

export const wholeOf = (
  reports: PageReports,
  chart: { readonly saved: SavedChart; open(saved: SavedChart): void },
  saves: Pick<SaveReports, 'keep' | 'isNew'>,
): HostedWhole => ({
  saving: {
    get now() {
      return chart.saved;
    },
    open: (saved) => chart.open(saved),
    keep: (...keeper) => saves.keep(...keeper),
    get isNew() {
      return saves.isNew;
    },
  },
  get isTelling() {
    return reports.isTelling;
  },
  hold: (run) => reports.hold(run),
  afterHold: (...report) => reports.tell(...report),
});
