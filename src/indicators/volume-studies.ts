import { systemClock } from '../clock.ts';
import type { ChartModule } from '../module-types.ts';
import { startingList } from './stored-list.ts';
import { attachStudies } from './volume-studies/attach.ts';
import { withOptions } from './volume-studies/options.ts';
import { readStudies } from './volume-studies/studies.ts';
import type { ActiveStudy, VolumeStudiesApi, VolumeStudiesOptions } from './volume-studies/types.ts';

export type {
  ActiveStudy,
  PickedId,
  Profile,
  ProfileRow,
  ProfileStyle,
  ProfileValues,
  Study,
  StudyChanges,
  StudyValues,
  VolumeDetail,
  VolumeRequest,
  VolumeSource,
  VolumeStudiesApi,
  VolumeStudiesLiveOptions,
  VolumeStudiesOptions,
  VwapStyle,
  VwapValues,
} from './volume-studies/types.ts';
export type { ChartModule } from '../module-types.ts';

/**
 * Volume by price. With `indicators` on the chart a trader finds it in its menu, under "Volume", and else it has a button of its own.
 * Throws for a wrong option.
 */
export function volumeStudies(
  options: VolumeStudiesOptions = {},
): ChartModule<'volumeStudies', VolumeStudiesApi, { active: readonly ActiveStudy[] }> {
  const { initial, ...live } = options;
  const first = withOptions({}, live);
  const usual = first.available.some(({ id }) => id === 'visible') ? [{ id: 'visible' }] : [];
  const start = startingList(initial ?? usual);
  return {
    name: 'volumeStudies',
    title: 'Volume profile',
    settings: { active: { default: start.active as readonly ActiveStudy[], read: readStudies } },
    attach: (chart) => attachStudies(chart, first, start, systemClock),
  };
}
