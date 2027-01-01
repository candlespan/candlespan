import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Latest } from '../../../../src/controls/search/latest.ts';

interface Request {
  text: string;
  signal: AbortSignal;
  resolve(value: string): void;
  reject(error: unknown): void;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup(delay = 250) {
  const requests: Request[] = [];
  const heard: unknown[] = [];
  const latest = new Latest<string>(
    delay,
    (text, signal) => new Promise((resolve, reject) => void requests.push({ text, signal, resolve, reject })),
    {
      result: (text, value) => void heard.push([text, value]),
      error: (text, error) => void heard.push([text, String(error)]),
    },
  );
  const texts = () => requests.map(({ text }) => text);
  return { latest, requests, heard, texts };
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

test('asks 250 ms after the last key, once', async () => {
  const { latest, requests, heard, texts } = setup();
  latest.ask('A');
  await wait(249);
  latest.ask('AA');
  await wait(249);
  expect(texts()).toEqual([]);
  await wait(1);
  expect(texts()).toEqual(['AA']);
  requests[0]!.resolve('found');
  await wait(10_000);
  expect(texts()).toEqual(['AA']);
  expect(heard).toEqual([['AA', 'found']]);
});

test('aborts the request before, and ignores its late answer or error', async () => {
  const { latest, requests, heard } = setup();
  latest.ask('A');
  await wait(250);
  latest.ask('AA');
  // At once, and not when the next request starts.
  expect(requests[0]!.signal.aborted).toBe(true);
  requests[0]!.resolve('late');
  await wait(250);
  latest.ask('AAP');
  requests[1]!.reject(new Error('late'));
  await wait(250);
  expect(requests.map(({ signal }) => signal.aborted)).toEqual([true, true, false]);
  expect(heard).toEqual([]);
  requests[2]!.reject(new Error('broken'));
  await wait(0);
  expect(heard).toEqual([['AAP', 'Error: broken']]);
});

test('cancel: nothing arrives any more', async () => {
  const { latest, requests, heard, texts } = setup();
  latest.cancel();
  latest.ask('A');
  latest.cancel();
  await wait(1000);
  expect(texts()).toEqual([]);
  for (const answer of [() => requests[0]!.resolve('late'), () => requests[1]!.reject(new Error('late'))]) {
    latest.ask('A');
    await wait(250);
    latest.cancel();
    expect(requests.at(-1)!.signal.aborted).toBe(true);
    answer();
    await wait(0);
  }
  expect(heard).toEqual([]);
  // It is not over for good.
  latest.ask('B');
  await wait(250);
  requests[2]!.resolve('found');
  await wait(0);
  expect(heard).toEqual([['B', 'found']]);
});

test('whoever hears of the abort can ask for something else, and that is the newest text then', async () => {
  const { latest, requests, heard, texts } = setup();
  latest.ask('A');
  await wait(250);
  requests[0]!.signal.addEventListener('abort', () => latest.ask('inner'));
  latest.ask('AA');
  await wait(250);
  expect(texts()).toEqual(['A', 'inner']);
  latest.ask('AAP');
  expect(requests[1]!.signal.aborted).toBe(true);
  requests[1]!.resolve('late');
  await wait(250);
  requests[2]!.resolve('found');
  await wait(0);
  expect(heard).toEqual([['AAP', 'found']]);
});

test('a changed delay counts from the next text on', async () => {
  const { latest, texts } = setup();
  latest.ask('A');
  latest.delay = 1000;
  await wait(250);
  expect(texts()).toEqual(['A']);
  latest.ask('B');
  await wait(999);
  expect(texts()).toEqual(['A']);
  await wait(1);
  expect(texts()).toEqual(['A', 'B']);
});

test('a function that throws is a failed request, one that answers at once is none', async () => {
  const heard: unknown[] = [];
  const on = {
    result: (text: string, value: string) => void heard.push([text, value]),
    error: (text: string, error: unknown) => void heard.push([text, String(error)]),
  };
  const run = (text: string) => {
    if (text === 'bad') {
      throw new Error('boom');
    }
    return text.toUpperCase() as unknown as Promise<string>;
  };
  const latest = new Latest<string>(0, run, on);
  for (const text of ['bad', 'good']) {
    latest.ask(text);
    await wait(0);
  }
  expect(heard).toEqual([
    ['bad', 'Error: boom'],
    ['good', 'GOOD'],
  ]);
});
