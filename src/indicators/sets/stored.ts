import type { ShownText } from '../../text.ts';
import type { InputValues } from '../define.ts';

/** An indicator of a set, as plain JSON. */
export interface SetEntry {
  readonly id: string;
  /** What it was called, for the time when nobody has it any more. */
  readonly name?: string | undefined;
  readonly hidden?: boolean | undefined;
  /** Of a set of the trader all that counted, also the defaults of that day. */
  readonly inputs?: InputValues | undefined;
  readonly pane?: 'main' | 'own' | undefined;
  /** Of one that comes from a list: its last version, also if that one does not work and an older one ran. Empty: nobody knew it. */
  readonly versionId?: string | undefined;
  /** As they were stored on the chart, where a newer definition has dropped or changed some of them. */
  readonly original?: Readonly<Record<string, unknown>> | undefined;
}

export interface SavedSet {
  readonly id: string;
  readonly name: string;
  readonly active: readonly SetEntry[];
}

/** All that one trader has saved. In one piece, so that a set and the choice of it go in one step. */
export interface SetBook {
  readonly version: 1;
  readonly sets: readonly SavedSet[];
  /** Of the set for new charts, one of the trader or of your page. */
  readonly defaultId: string | null;
}

/** What you store, as JSON. A server never has to look into `value`. */
export interface SetRow {
  readonly id: 'sets';
  /** One more with each change. 0: nothing is stored yet. */
  readonly rev: number;
  /** Unix ms of the last change, by the clock of your server. */
  readonly at: number;
  readonly value: SetBook;
}

export interface SetChange {
  readonly id: 'sets';
  /** The `rev` that the trader has seen. Store it only if that is still the newest one, in one step. */
  readonly basedOn: number;
  readonly value: SetBook;
}

/** `refused`: why not, for the trader, in English or in their language. */
export type SetAnswer = SetRow | { readonly refused: ShownText };

export interface SetCall {
  /** Aborts after 15 s without an answer, and when the last chart is gone. */
  readonly signal: AbortSignal;
}

/** Where the sets of one trader are. Each function may run several times with the same thing. */
export interface SetStorage {
  /** The row, or one with `rev: 0`, `at: 0` and an empty book. */
  load(call: SetCall): Promise<SetAnswer>;
  /** Answers with the row that is there now: the new one, or the one of somebody else who was first. */
  save(change: SetChange, call: SetCall): Promise<SetAnswer>;
  /** Calls `changed` when there could be something new. Returns the end of it. */
  watch?(changed: () => void): () => void;
}
