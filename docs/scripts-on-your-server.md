# Scripts on your own server

Scripts are experimental: until 1.0 every release can change them.

Scripts run in the browser of the trader, in [our sandbox](sandbox.md). If you want to run some on a
server of yours instead, this page says how their values get onto the chart and what you have
to keep them away from. **We give you no isolation for a server.** Whether yours is good enough is your
decision, and nothing on this page is a promise that it is safe.

Good reasons for a server are a script of yours whose text nobody shall read, prices that the page does
not have, and work that is too much for a phone.

## How the parts fit

A script on your server is a [study from your own server](indicators.md#a-study-from-your-own-server) for the chart. The
page asks for the values of its bars, and they may come late: the row says so, and no old value is
drawn as a new one. The code never gets to the page.

1. The page asks your server which scripts this trader has, and gets names, inputs and plots.
2. It makes one indicator of each. The trader adds them from the menu, and has the usual form.
3. When a bar has closed, `run` of the indicator asks for the values. Your server takes the program
   from its own store, runs it apart from everything else, and answers.

```ts
import type { LaterAnswer, LaterIndicator, PlotValues } from '@candlespan/indicators';

type Told = Pick<LaterIndicator, 'id' | 'name'> & {
  version: string;
  definition: Omit<LaterIndicator, 'id' | 'name' | 'run'>;
};
type Plots<T> = Record<string, (T | null)[]>;
type Values = { type: 'values'; times: number[]; values: Plots<number> | Plots<string>; colors: Plots<string> };

async function ask<T>(path: string, question?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(
    `/studies${path}`,
    question && { method: 'POST', body: JSON.stringify(question), signal },
  );
  // The chart asks again by itself: after 2, 10 and 60 seconds, and with the next bar.
  if (!response.ok) throw new Error(`The server answered with ${response.status}`);
  return (await response.json()) as T;
}

const studyOf = ({ id, name, version, definition }: Told): LaterIndicator => ({
  ...definition,
  id: `server:${id}`, // it is saved with the chart, so it never changes
  name,
  runs: 'close',
  async run({ bars, inputs, symbol, interval, pressed }, signal): Promise<LaterAnswer> {
    const last = bars.at(-1)!;
    const question = {
      version,
      symbol: symbol.id,
      interval,
      inputs,
      from: bars[0]!.time,
      to: last.time,
      close: last.close,
    };
    const answer = await ask<Values | Exclude<LaterAnswer, { type: 'values' }>>(
      `/${id}${pressed ? '?pressed' : ''}`,
      question,
      signal,
    );
    if (answer.type !== 'values') return answer;
    // By the time of the bar and never by its place: your server can lack some.
    const places = new Map(answer.times.map((time, i) => [time, i]));
    const inPlace = <T>(list: readonly (T | null)[]) => bars.map(({ time }) => list[places.get(time) ?? -1] ?? null);
    const plots = Object.entries(answer.values).map(([plot, list]): [string, PlotValues] => {
      const values = inPlace<number | string>(list) as (number | null)[];
      const colors = answer.colors[plot];
      return [plot, colors ? { values, colors: inPlace(colors) } : values];
    });
    return { type: 'values', values: Object.fromEntries(plots), warmup: 0 };
  },
});

/** For `available` of the indicators, before the chart is created. */
export const studiesOfServer = async () => (await ask<Told[]>('')).map(studyOf);
```

`examples/study-server.ts` in our repository is the other half, about 100 lines of Node. Start it with `node`. It
has one script that we have written, and leaves out the part that you have to build: `runApart`.

## What makes the values right

- **The same bars.** The server runs over bars of its own, so they have to be those of your datafeed. The
  sample sends the last price along, and the server refuses if it has another one. It compares
  only this one bar: a feed that corrects older bars has to correct them on both sides.
- **Always from the same first bar.** An average that never forgets has another value if it begins later. So
  the server runs over all bars it has, whatever part the page asks for, and `warmup` is 0.
- **Closed bars only.** With `runs: 'close'` the open bar has no value, and the row says "at the
  last close". With `runs: 'price'` the chart asks again as soon as it has an answer. Then your server needs
  the open bar as the page has it, and `lag` says how many milliseconds a value may be behind the price:
  1000 at most, and less if you set less. An older one is not shown.
- **Your numbers.** The chart checks the shape of an answer and not whether it is right.

`runWithoutSandbox` of `@candlespan/scripts/run` calculates in Node what our sandbox does in the browser. In its name is what
it lacks: a script in it can read files, open connections, end the process and never end itself. So it belongs
**into** the isolated place and never beside your server.

## What you have to isolate

The program in your store was made in the browser of a trader. That it lies in your database makes it no less
foreign, and nothing proves that it belongs to the text beside it. If your staff reads a script before it runs, make
the program from the text again on the server.

A script has to be kept away from

- **your network.** It stands inside of it otherwise, next to your other machines. It needs no connection at all,
  not even to look up a name.
- **files, secrets and the environment**, also those of the process that has started it.
- **scripts of other traders, and yours.** Two of them in one process can read and change each other.
  So one place for each trader, another one for scripts of yours, and none that goes from one trader to the next.
- **other processes.** Under the same user of the system one can end or read the other.
- **the processor and the memory.** An endless loop does not hear an `AbortSignal`: only ending the process from outside
  stops it. Limit time, memory and the number of processes, also after the answer has come.
- **your disk.** It can be filled.

Usual for that is a container without network for each trader, or better a small virtual machine, with a disk that can only
be read, a user without rights, and limits for all of the above. The program that starts it has the secrets and
stands outside. `node:vm`, a Worker of Node and its permission model are not made for foreign code: their
own documentation says so.

Try it before a trader does. Put a program in the place of a script that reads a file and the environment, opens a
connection, ends another process, takes all memory and never ends. Each has to fail.

## What your server has to check

- **Who asks:** from your own sign-in, never from the question.
- **Whose script it is,** and that it is not blocked. Take the program from your store, by its id, and never from the question.
- **Which prices this trader may see:** symbol, interval, how far back and how late. A script can give back every price that it gets.
- **How much:** the size of a question, how many run at once, and how many a trader can ask for in a minute. When a bar closes, all
  open charts ask in the same second.
- **What comes out of the script.** Read it up to a fixed size and take one answer for each question. The page checks it again, and shows
  its texts as text and never as HTML.
- **What was stopped.** Remember it until the trader presses "Start again", or the next bar starts it again. The question has
  `pressed` then.
- **Caches.** Values can be kept by script, version, inputs, symbol, interval and the last bar, for one trader.

## What does not exist

The [editor](script-editor.md) tries and runs what a trader writes in the sandbox of the browser. It cannot try a
script on your server. If your traders need that, tell us: we add it when somebody asks for it.
