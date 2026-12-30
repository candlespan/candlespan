import type { LaterAnswer, LaterIndicator } from '../src/indicators.ts';

export type ServerAnswer = 'at once' | 'after 3 s' | 'fails' | 'never' | 'nonsense';

interface Asked {
  readonly closes: readonly number[];
  readonly length: number;
  readonly known: number;
}

/** What the "server" does with the text of a request. It sends text back too, as a real one: a Float64Array would not survive that. */
function calculate(text: string): string {
  const { closes, length, known } = JSON.parse(text) as Asked;
  // Made up: the last `length` moves of the price, added up.
  const value = closes.map((close, i) => (i < length ? null : Math.round((close - closes[i - length]!) * 100) / 100));
  return JSON.stringify({
    type: 'values',
    values: { value: value.slice(known) },
    from: known,
    warmup: length,
  } satisfies LaterAnswer);
}

export const wait = (milliseconds: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    });
  });

/** A study of a server that does not exist. `log` hears of every call and of its end. */
export function madeUpStudy(
  runs: 'close' | 'price',
  answers: () => ServerAnswer,
  log: (line: string) => void,
): LaterIndicator<'flow'> {
  return {
    id: 'flow',
    name: 'Order flow',
    inputs: {
      length: { type: 'integer', label: 'Length', default: 14, min: 1, max: 500 },
      color: { type: 'color', label: 'Color', default: '#3b82f6' },
    },
    pane: 'own',
    plots: { value: { type: 'line', color: 'color' } },
    levels: [0],
    decimals: 2,
    runs,
    async run({ bars, inputs, symbol, interval, known = 0, pressed }, signal) {
      const length = inputs.length as number;
      const how = answers();
      const began = Date.now();
      const title = `${symbol.name} ${interval}, length ${length}`;
      log(`${title}: ${bars.length} bars, ${known} known${pressed ? ', "Try again"' : ''}`);
      try {
        await wait(how === 'after 3 s' ? 3000 : how === 'never' ? 3_600_000 : 50, signal);
      } catch (reason) {
        log(`${title}: not wanted any more`);
        throw reason;
      }
      if (how === 'fails') {
        log(`${title}: failed`);
        throw new Error('The made-up server has no answer today');
      }
      const answer = calculate(
        JSON.stringify({ closes: bars.map(({ close }) => close), length, known } satisfies Asked),
      );
      log(`${title}: answer after ${((Date.now() - began) / 1000).toFixed(1)} s`);
      return JSON.parse(
        how === 'nonsense' ? '{"type":"values","values":{"value":[1,2]},"warmup":0}' : answer,
      ) as LaterAnswer;
    },
  };
}
