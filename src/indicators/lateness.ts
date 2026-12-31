/** Milliseconds that a value may be behind the price before anybody has to see it. */
const IN_TIME = 250;
// Guesses, so that the row does not flicker.
/** So long a value has to be in time before it is full again. */
const CALM = 2000;
/** So many dashes within DASHES_WITHIN stay, and so does one that lasts as long. */
const DASHES = 3;
const DASHES_WITHIN = 10_000;

/** full: as it is. late: paler, with a dotted line. none: a dash. too slow: a dash that stays, and the row says why. */
export type Look = 'full' | 'late' | 'none' | 'too slow';

/** How the value at the newest bar of a run looks. Knows no bars and has no clock: times come in as milliseconds. */
export class Lateness {
  private readonly lag: number;
  /** From this age on it is late, or a dash. */
  private readonly inTime: number;
  private counts = false; // whether an answer came since the restart
  // Moments, Infinity for never. They hold until the next call of `behind`, so `look` changes nothing.
  private since = Infinity;
  /** What was late is forgotten then, if the value is in time until then. */
  private calm = -Infinity;
  /** Of the last dashes, in their order. The last one may still come. */
  private dashes: readonly number[] = [];
  /** When the dash began that is there without a break, or will. */
  private dash = Infinity;
  private tooSlow = false;

  constructor(lag: number) {
    this.lag = lag;
    this.inTime = Math.min(IN_TIME, lag);
  }

  /** Another symbol, another input, or a time without frames: nothing before it counts, and the next answer is shown in full at once. */
  restart(): void {
    this.counts = false;
    this.forget();
  }

  /** Since when a price is there that the shown values lack, null if they have all. `answered`: an answer has just brought them. */
  behind(since: number | null, now: number, answered: boolean): void {
    const from = since ?? Infinity;
    if (from === this.since && !answered) {
      return;
    }
    if (!this.counts) {
      this.forget();
    }

    this.tooSlow = this.look(now) === 'too slow';
    if (this.counts && now >= this.since + this.inTime) {
      this.calm = now + CALM;
    }
    this.counts ||= answered;
    this.since = from;
    const dash = Math.max(now, from + this.lag);
    const unbroken = this.dash <= now && dash <= now;
    if (!unbroken) {
      this.dash = dash;
    } else if (answered && now - this.dash >= DASHES_WITHIN) {
      this.tooSlow = true;
    }
    this.dashes = [...this.dashes.filter((at) => at <= now), dash].slice(-DASHES);
  }

  look(now: number): Look {
    const late = this.since + this.inTime;
    const remembered = now < this.calm || late < this.calm;
    const often = this.dashes.length === DASHES && this.dashes.at(-1)! - this.dashes[0]! <= DASHES_WITHIN;
    if ((this.tooSlow && remembered) || (often && now >= this.dashes.at(-1)!)) {
      return 'too slow';
    }
    if (now >= this.since + this.lag) {
      return 'none';
    }
    return now >= late || remembered ? 'late' : 'full';
  }

  /** Milliseconds until `look` changes without a call of `behind`, null if it does not. */
  next(now: number): number | null {
    const look = this.look(now);
    const changes = [this.since + this.inTime, this.since + this.lag, this.calm].filter(
      (at) => at > now && at < Infinity && this.look(at) !== look,
    );
    return changes.length ? Math.min(...changes) - now : null;
  }

  /** All but `since`: the price that the values lack does not get younger. */
  private forget(): void {
    this.calm = -Infinity;
    this.dashes = [];
    this.dash = Infinity;
  }
}
