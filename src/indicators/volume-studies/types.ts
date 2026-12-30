import type { Changes } from '../../module-types.ts';
import type { Bar, Interval } from '../../types.ts';

/** How a profile looks. What is missing is as `defaults` of the options have it. */
export type ProfileStyle = Changes<{
  /** Like '#8a8f9c'. */
  color: string;
  /** Where the rows begin. */
  side: 'left' | 'right';
  /** Of the longest row, in percent of the room of its bars, 5 to 50. Never more than 160 CSS pixels. */
  width: number;
  /** At most so many, 2 to 200. Each has as many whole ticks as the others, only the highest one can have fewer. */
  rows: number;
  /** How much of the volume is in the value area, in percent, 1 to 100. */
  area: number;
  /** The lines at the point of control and at the edges of the value area. */
  lines: boolean;
}>;

/** How an anchored VWAP looks. What is missing is as `vwap` of the options has it. */
export type VwapStyle = Changes<{
  /** Like '#d9468f'. */
  color: string;
  /** 0.5 to 10. */
  lineWidth: number;
}>;

interface Start {
  /** When its first bar opened, in milliseconds since 1970. */
  readonly from: number;
  /** `SymbolInfo.id`. `add` takes that of the chart. In `initial` without it: for every symbol. */
  readonly symbolId?: string | undefined;
  /** On which it was picked. Default: that of the chart. */
  readonly interval?: Interval | undefined;
}

/**
 * One that is put on a chart: a profile of the bars in view, one of each trading day in view, or one of the
 * bars that a trader has picked. Stored as JSON it fits into
 * `initial`. The volume-weighted average price is one line from its first bar on.
 */
export type Study = {
  /** Not drawn, but still in the list and in the legend. */
  readonly hidden?: boolean | undefined;
} & (
  | { readonly id: 'visible' | 'sessions'; readonly inputs?: ProfileStyle | undefined }
  | (Start & {
      readonly id: 'fixed';
      /** When its last bar opened. That bar belongs to it. */
      readonly to: number;
      readonly inputs?: ProfileStyle | undefined;
    })
  | (Start & { readonly id: 'anchoredVwap'; readonly inputs?: VwapStyle | undefined })
);

/** One on the chart. `key` stays the same whatever changes. */
export type ActiveStudy = Readonly<Study & { key: string }>;

/**
 * What was traded inside of one bar, all of it: at each price, or in smaller bars. `time` is when the bar opened. Its volume has to
 * be that of the bar.
 */
export type VolumeDetail = { readonly time: number } & (
  | { readonly prices: readonly { readonly price: number; readonly volume: number }[]; readonly bars?: undefined }
  | { readonly bars: readonly Required<Pick<Bar, 'low' | 'high' | 'volume'>>[]; readonly prices?: undefined }
);

export interface VolumeRequest {
  /** `SymbolInfo.id`. */
  readonly symbolId: string;
  readonly interval: Interval;
  /** When the bars opened, up to 500, in milliseconds since 1970. All of them have closed. */
  readonly times: readonly number[];
}

export interface VolumeSource {
  /**
   * What you know about these bars. Leave out those that you know nothing about: they stay estimated, and the chart asks again after
   * a minute. It does not for one with an empty list. The signal aborts for another symbol or interval, and after 10 seconds.
   */
  getVolume(request: VolumeRequest, signal: AbortSignal): readonly VolumeDetail[] | Promise<readonly VolumeDetail[]>;
}

/** What can be changed while a chart is running. */
export type VolumeStudiesLiveOptions = Changes<{
  /** What a trader can add, in this order. Default: all. */
  available: readonly Study['id'][];
  /** Whether there is a menu, and buttons in the legend. Default `true`. What was picked can be moved in any case. */
  controls: boolean;
  /** What new profiles look like. */
  defaults: ProfileStyle;
  /** What new anchored VWAPs look like. */
  vwap: VwapStyle;
  /** For a profile that is no estimate, if you know what was traded at which price. */
  source: VolumeSource;
}>;

export type VolumeStudiesOptions = VolumeStudiesLiveOptions & {
  /** What a trader has who has never changed the list. Default: the volume profile. */
  readonly initial?: readonly Study[] | undefined;
};

/** Prices from `low` to `high`, both included, and what was traded there. */
export interface ProfileRow {
  readonly low: number;
  readonly high: number;
  readonly volume: number;
}

export interface Profile {
  /** When the first and the last of its bars opened. */
  readonly from: number;
  readonly to: number;
  /** From the lowest price on. Those without volume are there too. */
  readonly rows: readonly ProfileRow[];
  readonly total: number;
  /** The point of control: the row with the most volume. Null while the volume of a bar is missing, and if nothing was traded. */
  readonly point: ProfileRow | null;
  /** The lowest and the highest price of the value area, and null as `point`. */
  readonly area: { readonly low: number; readonly high: number } | null;
  /** How many bars it has, and how many of them have a volume. */
  readonly bars: number;
  readonly covered: number;
  /** Of how many your `source` has said at which prices it was traded. All others are estimates. */
  readonly byPrice: number;
  /** Its last bar has not closed, so all of it can still change. */
  readonly open: boolean;
}

/** Those whose bars a trader picks. */
export type PickedId = 'fixed' | 'anchoredVwap';

interface ChangesById {
  visible: { hidden: boolean; inputs: ProfileStyle };
  sessions: ChangesById['visible'];
  /** With only one of `from` and `to` the other end stays where it is. */
  fixed: ChangesById['visible'] & { from: number; to: number };
  anchoredVwap: { hidden: boolean; inputs: VwapStyle; from: number };
}

/** What `change` takes for a study of this kind. */
export type StudyChanges<Id extends Study['id'] = Study['id']> = Id extends Id ? Changes<ChangesById[Id]> : never;

/** What a study shows now, for the page. For display only: nobody should trade by an estimate. */
export type StudyValues = {
  readonly symbolId: string;
  readonly interval: Interval;
} & (ProfileValues | VwapValues);

export interface ProfileValues {
  readonly id: 'visible' | 'sessions' | 'fixed';
  /** One, or one of each trading day in view, the oldest first. */
  readonly profiles: readonly Profile[];
}

export interface VwapValues {
  readonly id: 'anchoredVwap';
  /** When the newest bar opened. */
  readonly time: number;
  /** At that bar. Null before anything was traded, and if a bar since the start has no volume. */
  readonly value: number | null;
  /** That bar has not closed. */
  readonly open: boolean;
}

export interface VolumeStudiesApi {
  /** Those of this symbol. Read them again after a change. */
  readonly active: readonly ActiveStudy[];
  /** Calls it now, and after every change of `active`. Returns the end of it. */
  watch(listener: () => void): () => void;
  /** What does not fit throws, and changes nothing. */
  add<S extends Study>(study: S): ActiveStudy & { readonly id: S['id'] };
  /** What is missing or `undefined` stays as it is, also in `inputs`. */
  change<Id extends Study['id']>(item: ActiveStudy & { readonly id: Id }, changes: StudyChanges<Id>): void;
  /** Which one a trader picks bars for now. */
  readonly now: { readonly picking: PickedId | null };
  /** Lets the trader pick the bars of a new one, as its item in the menu does. Null: not any more. */
  use(id: PickedId | null): void;
  /** Does nothing for one that is not on the chart any more. */
  remove(item: ActiveStudy): void;
  /** Takes the last removal back, or the last change of where one begins or ends, until the next change or symbol. */
  undo(): void;
  /** What is missing stays as it is, and `undefined` puts an option back to its default. */
  update(options: VolumeStudiesLiveOptions): void;
  /** Null while it shows nothing. */
  valuesOf(item: ActiveStudy): StudyValues | null;
  /** Tells `listener` the values of now, and then those of each picture that has others. Returns the end of it. */
  watchValues(item: ActiveStudy, listener: (values: StudyValues | null) => void): () => void;
}
