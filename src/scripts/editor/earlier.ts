import type { ShownText } from '../../indicators/later.ts';
import { reasonOf } from '../../reason-of.ts';
import { texts } from '../texts.ts';
import type { EarlierText, ScriptId, Scripts } from '../types.ts';

/** The older texts of one script, while the trader looks at them. */
export class EarlierTexts {
  /** null: not here yet. The newest first. */
  list: readonly EarlierText[] | null = null;
  picked: EarlierText | null = null;
  /** Why there is no list. */
  problem: ShownText | null = null;
  private readonly end = new AbortController();

  constructor(
    readonly id: ScriptId,
    private readonly around: {
      readonly scripts: Pick<Scripts, 'earlier'>;
      readonly changed: () => void;
      readonly report: (error: unknown) => void;
    },
  ) {}

  async load(): Promise<void> {
    const { scripts, changed, report } = this.around;
    const { signal } = this.end;
    this.problem = null;
    changed();
    try {
      const list = await scripts.earlier(this.id, signal);
      if (signal.aborted) {
        return;
      }
      this.list = list;
      this.picked = list[0] ?? null;
    } catch (cause) {
      if (signal.aborted) {
        return;
      }
      report(new Error(`scripts: "earlier" failed: ${reasonOf(cause)}`, { cause }));
      this.problem = { text: texts.noAnswer };
    }
    changed();
  }

  pick(version: number): void {
    this.picked = this.list?.find((each) => each.version === version) ?? null;
    this.around.changed();
  }

  close(): void {
    this.end.abort();
  }
}
