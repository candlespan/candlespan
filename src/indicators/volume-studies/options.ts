import { withChanges } from '../../known-options.ts';
import { IDS, studiesWith } from './definitions.ts';
import type { VolumeStudiesLiveOptions } from './types.ts';

const NAMES = [
  'available',
  'controls',
  'defaults',
  'vwap',
  'source',
] as const satisfies readonly (keyof VolumeStudiesLiveOptions)[];

export interface Settings {
  /** What the page has given, for the next change. */
  readonly given: Partial<VolumeStudiesLiveOptions>;
  readonly available: ReturnType<typeof studiesWith>;
  /** Also those that are not available: what is on the chart stays. */
  readonly all: ReturnType<typeof studiesWith>;
  readonly controls: boolean;
  readonly source: VolumeStudiesLiveOptions['source'];
}

/** Throws for a wrong option, and nothing is taken over then. */
export function withOptions(current: Partial<VolumeStudiesLiveOptions>, changes: VolumeStudiesLiveOptions): Settings {
  const given = withChanges<VolumeStudiesLiveOptions>('volumeStudies', NAMES, current, changes);
  const { available = IDS, controls = true, defaults, vwap, source } = given;
  if (!Array.isArray(available)) {
    throw new TypeError('volumeStudies: "available" must be a list');
  }
  const unknown = available.find((id) => !IDS.includes(id));
  if (unknown !== undefined) {
    throw new RangeError(`volumeStudies: there is no "${String(unknown)}". There are: ${IDS.join(', ')}`);
  }
  if (typeof controls !== 'boolean') {
    throw new TypeError(`volumeStudies: "controls" must be a boolean, got ${typeof controls}`);
  }
  if (source !== undefined && typeof source?.getVolume !== 'function') {
    throw new TypeError('volumeStudies: "source" needs a function "getVolume"');
  }
  const all = studiesWith(defaults, vwap);
  return {
    given,
    controls,
    all,
    source,
    available: [...new Set(available)].map((id) => all.find((study) => study.id === id)!),
  };
}
