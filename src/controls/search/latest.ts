type Run<T> = (text: string, signal: AbortSignal) => Promise<T>;

interface Listeners<T> {
  result(text: string, value: T): void;
  error(text: string, error: unknown): void;
}

/** Asks for the newest text once it has rested for a while. Only the answer to that text arrives. */
export class Latest<T> {
  delay: number; // ms, of the next text
  private readonly run: Run<T>;
  private readonly on: Listeners<T>;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private request: AbortController | undefined;

  constructor(delay: number, run: Run<T>, on: Listeners<T>) {
    this.delay = delay;
    this.run = run;
    this.on = on;
  }

  ask(text: string): void {
    const { request: before } = this;
    const { signal } = (this.request = new AbortController());
    clearTimeout(this.timer);
    before?.abort();
    // Whoever heard of that has asked for something newer.
    if (signal.aborted) {
      return;
    }
    this.timer = setTimeout(() => void this.send(text, signal), this.delay);
  }

  /** Nothing that was asked before arrives any more. */
  cancel(): void {
    clearTimeout(this.timer);
    this.request?.abort();
  }

  private async send(text: string, signal: AbortSignal): Promise<void> {
    let value: T;
    try {
      value = await this.run(text, signal);
    } catch (error) {
      if (!signal.aborted) {
        this.on.error(text, error);
      }
      return;
    }
    if (!signal.aborted) {
      this.on.result(text, value);
    }
  }
}
