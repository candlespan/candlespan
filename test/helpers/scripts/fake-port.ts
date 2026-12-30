import type { FromWorker, RunOrder } from '../../../src/scripts/messages.ts';

/** What a port needs here. A message arrives at once, so no test waits for a real task. */
class FakePort {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  other: FakePort | undefined;
  isClosed = false;

  postMessage(data: unknown): void {
    if (!this.isClosed) this.other?.onmessage?.({ data });
  }

  close(): void {
    this.isClosed = true;
  }
}

export function fakeChannel(): { port1: MessagePort; port2: MessagePort } {
  const [port1, port2] = [new FakePort(), new FakePort()];
  port1.other = port2;
  port2.other = port1;
  return { port1, port2 } as unknown as { port1: MessagePort; port2: MessagePort };
}

/** Our part in a Worker, which says what the test wants. */
export class FakeWorker {
  readonly orders: RunOrder[] = [];

  constructor(private readonly port: MessagePort) {
    port.onmessage = ({ data }) => void this.orders.push(data as RunOrder);
  }

  say(message: unknown): void {
    this.port.postMessage(message);
  }

  ready(): void {
    this.say({ is: 'ready' } satisfies FromWorker);
  }

  unsafe(why: string): void {
    this.say({ is: 'unsafe', why } satisfies FromWorker);
  }

  begins(run: number): void {
    this.say({ is: 'begins', run } satisfies FromWorker);
  }

  values(run: number, values: Record<string, Float64Array>, warmup = 0): void {
    this.say({ is: 'values', run, values, warmup } satisfies FromWorker);
  }

  problem(
    run: number,
    problem: { text: string; values?: Record<string, string | number>; line: number | null },
    forGood?: boolean,
  ): void {
    this.say({ is: 'problem', run, problem, ...(forGood && { forGood }) } satisfies FromWorker);
  }
}
