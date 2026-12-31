import type { ChartError, ChartOptions } from '../types.ts';

/** The host's handler runs inside draws, observers and the datafeed's callbacks, so it may not throw through them. */
export function reportError(onError: ChartOptions['onError'], error: ChartError): void {
  if (!onError) {
    return console.error(error);
  }
  try {
    onError(error);
  } catch (cause) {
    console.error('candlespan: onError threw', cause, 'while reporting', error);
  }
}

/**
 * Reports to the page, but nothing before createChart has returned, because the handler may want to use the chart,
 * and nothing after `close`.
 */
export class ErrorReporter {
  private readonly onError: () => ChartOptions['onError'];
  private held: ChartError[] | null = [];
  private closed = false;

  /** `onError` is asked for every time, because the page can change it. */
  constructor(onError: () => ChartOptions['onError']) {
    this.onError = onError;
    queueMicrotask(() => {
      const held = this.held!;
      this.held = null;
      held.forEach((error) => this.report(error));
    });
  }

  report(error: ChartError): void {
    if (this.closed) {
      return;
    }
    if (this.held) {
      this.held.push(error);
    } else {
      reportError(this.onError(), error);
    }
  }

  close(): void {
    this.closed = true;
  }
}
