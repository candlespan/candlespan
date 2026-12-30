# Write scripts in VS Code

Copy this folder, write indicators in `scripts/`, and see each one on a chart as soon
as you save it. The types come with `@candlespan/scripts`, so completion and mistakes are there
in every editor that knows TypeScript. No setting and no extension is needed. We have
checked it with the TypeScript 6.0 that VS Code brings, and with 7.1.

Scripts are experimental: until 1.0 every release can change them.

## Try it

You need Node 22.18 or newer. It uses the packages of this repository, so build them first, in the
root of the repository:

```sh
npm ci && npm run build
```

Then, from there:

```sh
cd examples/script-project
npm install
code .          # opens VS Code
npm run dev     # open the address that it prints, for example http://localhost:5173
```

After another build of candlespan run `npm ci` here: it copies the packages again.

Now open `scripts/trend.ts` in VS Code.

- Type `bar.` in the last function: everything that a bar has, each with an example.
- Hover over `ema` to read what it does.
- Change `sma(slow)` to `ema(slow)` and save: the chart has the new line at once.
- Write `calm(bar)`: VS Code marks it, because `calm` takes a number.
- Write `none` in place of `calm(bar.close)` and save: the page and the terminal say
  `trend.ts:21 ReferenceError: none is not defined`, and a click on that in the terminal
  of VS Code goes there. The chart keeps the version that worked.

For a new script copy `scripts/trend.ts`. Every `.ts` file in that folder is one script,
and it can import only `@candlespan/scripts/sdk`.

## Commands

|                                      |                                                                                                                |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                        | A chart with the bars of `bars.csv` and your scripts. They run in the same sandbox as on the page of a broker. |
| `npm run check`                      | The types of all files.                                                                                        |
| `npm test`                           | Tests without a browser, see `test/trend.test.ts`.                                                             |
| `npm run build`                      | Checks and tries each script, and writes `dist/scripts.json`.                                                  |
| `npm run values -- scripts/trend.ts` | The value of each plot at each bar, for a spreadsheet.                                                         |

`npm test`, `npm run build` and `npm run values` run a script in Node, where nothing
keeps it away from your files. That is right for scripts of your own. Never run one there
that you have not read.

`bars.csv` has 500 made-up bars. For others replace the file, with the same first line,
and set symbol, interval and time zone in `tools/market.ts`.

## Give it to a broker

`dist/scripts.json` has every script with its source and with the program that runs. A page
with candlespan can show them to its traders:

```ts
const ours = scripts({
  sandbox: '/sandbox.html',
  storage: {
    async load(signal) {
      const answer = await fetch('/scripts.json', { signal });
      const { scripts } = await answer.json();
      return scripts.map((script) => ({ ...script, author: 'ACME Broker' }));
    },
  },
});
```

The id of a script is the name of its file, and charts are saved with it. So do not rename
a file that is in use.

To put your scripts into the editor on the page of a broker, open the list at its top, press
"Import" and pick `dist/scripts.json`, or the `.ts` file of one script. It takes only the
text, and tries each script again before it stores it.

## With a package file

Outside of the repository `file:../..` points nowhere. Make package files there with
`npm run build && npm pack . ./packages/indicators ./packages/scripts`, and install them here:

```sh
npm install /path/to/candlespan/candlespan-{core,indicators,scripts}-*.tgz
```
