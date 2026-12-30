export interface ScriptFile {
  readonly file: string;
  readonly source: string;
}

export interface ScriptProblem {
  /** From 1. null: nobody knows it. */
  readonly line: number | null;
  readonly column: number | null;
  readonly text: string;
}

/** What came out of a run. No problems: it works. */
export interface ScriptReport {
  readonly file: string;
  readonly name: string;
  readonly problems: readonly ScriptProblem[];
}
