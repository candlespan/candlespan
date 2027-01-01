import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { transform } from 'sucrase';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { madeUpBars, madeUpServerScript } from '../../../examples/made-up-server-script.ts';
import { studyServer, type AroundScripts } from '../../../examples/study-server.ts';
import { checkUnit } from '../../../src/data/bars.ts';
import { checkedLater, type LaterIndicator, type LaterRequest } from '../../../src/indicators/later.ts';
import { runWithoutSandbox } from '../../../src/script/run.ts';
import type { Bar } from '../../../src/types.ts';

const market = madeUpBars('ann', 'ACME', '1m')!;
const { signal } = new AbortController();
let user: string | null = 'ann';
let runApart = vi.fn<AroundScripts['runApart']>();
let running: ReturnType<typeof studyServer>;
let studies: () => Promise<LaterIndicator[]>;

/** The half of the page as the docs have it, with the address of this server. */
function pageHalf(address: string) {
  const text = readFileSync('docs/scripts-on-your-server.md', 'utf8').split('```ts\n')[1]!.split('```')[0]!;
  const code = transform(text, { transforms: ['typescript', 'imports'] }).code.replace(
    '`/studies',
    `\`${address}/studies`,
  );
  const found = {} as { studiesOfServer: () => Promise<LaterIndicator[]> };
  Function('exports', code)(found);
  return found.studiesOfServer;
}

beforeEach(async () => {
  user = 'ann';
  runApart = vi.fn<AroundScripts['runApart']>(async (program, run) => runWithoutSandbox(program, run));
  running = studyServer({
    userOf: () => user,
    scriptsOf: (who) => (who === 'ann' ? [madeUpServerScript] : []),
    barsOf: madeUpBars,
    runApart: (...given) => runApart(...given),
  }).listen(0, '127.0.0.1');
  await once(running, 'listening');
  studies = pageHalf(`http://127.0.0.1:${(running.address() as AddressInfo).port}`);
});
afterEach(() => void running.close());

const asked = (bars: readonly Bar[], changes: Partial<LaterRequest> = {}): LaterRequest => ({
  bars,
  inputs: { length: 10 },
  symbol: market.symbol,
  interval: '1m',
  complete: false,
  ...changes,
});

test('the chart takes the bars of the made-up market: their times are milliseconds', () => {
  expect(checkUnit(market.bars, '1m')).toBeNull();
});

test('the page gets a study without its code, and each value belongs to its bar, whatever part of the history it has', async () => {
  const [study] = await studies();
  expect(checkedLater(study!)).toMatchObject({ id: 'server:pace', name: 'Pace', pane: 'own', runs: 'close' });
  expect(JSON.stringify(study)).not.toContain('closes');
  // The server has no bar of this time.
  const bars = [
    ...market.bars.slice(200, 210),
    { ...market.bars[210]!, time: market.bars[210]!.time - 1 },
    ...market.bars.slice(211, 300),
  ];
  const answer = await study!.run(asked(bars), signal);
  const right = bars.map(({ time, close }) => {
    const at = market.bars.findIndex((bar) => bar.time === time);
    return at < 0 ? null : close - market.bars[at - 10]!.close;
  });
  expect(answer).toEqual({ type: 'values', values: { pace: right }, warmup: 0 });
  // Not the bars after the last one of the page.
  expect(runApart.mock.calls[0]![1].bars).toHaveLength(300);
});

test('no value for another price, another market, another user or an older version', async () => {
  const [study] = await studies();
  const bars = market.bars.slice(0, 50);
  const other = [...bars.slice(0, -1), { ...bars.at(-1)!, close: 1 }];
  expect(await study!.run(asked(other), signal)).toEqual({
    type: 'problem',
    problem: { text: 'The server has other prices' },
    again: 'bars',
  });
  expect(await study!.run(asked(bars, { interval: '5m' }), signal)).toMatchObject({ type: 'problem', again: 'change' });
  await expect(study!.run(asked([{ ...bars[0]!, time: 9_999_999_999 }]), signal)).rejects.toThrow('503');
  user = 'bob';
  await expect(study!.run(asked(bars), signal)).rejects.toThrow('404');
  expect(await studies()).toEqual([]);
  user = null;
  await expect(studies()).rejects.toThrow('401');
  expect(runApart).not.toHaveBeenCalled();
});

test('one that is too slow is stopped until the trader presses, and its place hears of it', async () => {
  const slow = { type: 'problem', problem: { text: 'stopped, too slow' }, again: 'press' };
  const [study] = await studies();
  const request = asked(market.bars.slice(0, 50));
  const abort = new AbortController();
  const limit = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(abort.signal);
  runApart.mockImplementationOnce(() => (setTimeout(() => abort.abort()), new Promise(() => {})));
  expect(await study!.run(request, signal)).toEqual(slow);
  limit.mockRestore();
  expect(await study!.run(request, signal)).toEqual(slow);
  expect(runApart).toHaveBeenCalledTimes(1);
  expect(await study!.run({ ...request, pressed: true }, signal)).toMatchObject({ type: 'values' });
  expect(await study!.run(request, signal)).toMatchObject({ type: 'values' });
});

test('a mistake of the script comes with its words, and colors with their bars', async () => {
  const [study] = await studies();
  const request = asked(market.bars.slice(0, 50));
  runApart.mockResolvedValueOnce({ type: 'problem', problem: { text: 'x is not defined' }, line: 3 });
  expect(await study!.run(request, signal)).toEqual({
    type: 'problem',
    problem: { text: 'x is not defined' },
    again: 'bars',
  });
  runApart.mockResolvedValueOnce({ type: 'problem', problem: { text: 'Too short' }, line: null, ofInputs: true });
  expect(await study!.run(request, signal)).toEqual({
    type: 'problem',
    problem: { text: 'Too short' },
    again: 'change',
  });
  const list = <T>(value: T) => market.bars.slice(0, 50).map(() => value);
  runApart.mockResolvedValueOnce({
    type: 'values',
    values: { pace: list(1) },
    colors: { pace: list('line') },
    definition: { ...madeUpServerScript.program.definition, name: 'Pace' },
  });
  expect(await study!.run(request, signal)).toEqual({
    type: 'values',
    values: { pace: { values: list(1), colors: list('line') } },
    warmup: 0,
  });
});
