/** Runs all of them, also after one that throws: for steps that nobody could make up for if they were left out. */
export function runAll(steps: readonly (() => void)[]): void {
  for (const step of steps) {
    try {
      step();
    } catch (error) {
      console.error('candlespan: a part of the chart has failed', error);
    }
  }
}
