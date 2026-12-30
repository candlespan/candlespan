import type { Layer } from '../../module-types.ts';
import type { ActiveItem } from '../active-list.ts';

/** What draws one study. */
export interface StudyLayer extends Layer {
  /** What lies above the candles, of one that is drawn below them. */
  readonly above?: Layer | undefined;
  /** Whether its row shows numbers for this bar that are estimates. */
  isEstimateAt?(index: number): boolean;
  /** The same one with other inputs or another place, or hidden. */
  follow(item: ActiveItem): void;
  /** The chart goes to another symbol or interval, or the study is gone. */
  leave(): void;
}
