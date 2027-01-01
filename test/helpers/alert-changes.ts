import { changesOf, type Changes } from '../../src/alerts/changes.ts';
import { listOf, type SourceList } from '../../src/alerts/source.ts';
import type { AlertAnswer, AlertChange, AlertRow, AlertSource } from '../../src/alerts/types.ts';
import { settle } from './some-alerts.ts';
import { FakeClock } from './fake-clock.ts';

interface Request {
  readonly change: AlertChange;
  readonly signal: AbortSignal;
  answer(answer?: unknown): Promise<void>;
  fail(): Promise<void>;
}

/** A server whose list a test changes, and which answers a write when the test says so. */
export async function changesWith({
  alerts = [] as AlertRow[],
  rev = undefined as number | undefined,
  canSave = true,
} = {}) {
  const clock = new FakeClock();
  /** `slow`: what a question for the list has to wait for. It has the list of when it was asked. */
  const server = { alerts, rev, isDown: false, reads: 0, slow: null as Promise<void> | null };
  const requests: Request[] = [];
  const errors: string[] = [];
  const report = (error: unknown) => void errors.push((error as Error).message);
  const source: AlertSource = {
    async getAlerts() {
      server.reads++;
      if (server.isDown) {
        throw new Error('down');
      }
      const answer = { alerts: server.alerts, rev: server.rev };
      await server.slow;
      return answer;
    },
    watch: () => () => {},
    ...(canSave && {
      save: (change, signal) =>
        new Promise<AlertAnswer>((resolve, reject) => {
          const then = async (act: () => void) => (act(), settle());
          requests.push({
            change,
            signal,
            answer: (answer) => then(() => resolve(answer as AlertAnswer)),
            fail: () => then(() => reject(new Error('cut'))),
          });
        }),
    }),
  };
  const list: SourceList = listOf({ source, clock, report, took: (begun) => changes.took(begun), changed() {} });
  /** What a chart knows that looks only when it is told to. */
  let seen = {};
  const look = () => ({ open: [...changes.open.keys()], canUndo: changes.canUndo });
  const changes: Changes = changesOf({ source, clock, list, report, changed: () => void (seen = look()) });
  const pass = async (milliseconds: number) => (clock.advance(milliseconds), settle());
  await pass(0);
  /** How a write has ended, or 'open'. */
  const follow = (write: Promise<unknown>) => {
    const end = { is: 'open' as unknown };
    write.then(
      (value) => (end.is = value ?? 'done'),
      (error: Error) => (end.is = error.message),
    );
    return end;
  };
  const at = (id: string) => list.alerts.find((each) => each.id === id)!;
  /** Whether the chart was told of the state that is there now. */
  const isKnown = () => JSON.stringify(seen) === JSON.stringify(look());
  /** Holds back each list until what this gives is called. */
  const holdLists = () => {
    let go = () => {};
    const slow = new Promise<void>((resolve) => (go = resolve));
    server.slow = slow;
    return async () => {
      if (server.slow === slow) {
        server.slow = null;
      }
      go();
      await settle();
    };
  };
  return {
    isKnown,
    holdLists,
    list,
    changes,
    server,
    requests,
    errors,
    clock,
    pass,
    follow,
    at,
    prices: () => list.alerts.map(({ rule }) => rule.price),
  };
}

export const NEW = {
  symbolId: 'AAPL',
  rule: { kind: 'price', price: 103, when: 'reaches' },
  text: '',
  paused: false,
  channels: [],
} as const;
export const to = (price: number) => ({ rule: { kind: 'price', price, when: 'reaches' } }) as const;
