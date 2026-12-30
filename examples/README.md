# Examples

Whoever has installed `@candlespan/core` finds these files in
`node_modules/@candlespan/core/examples/`, without `gallery`. The commands on this page need a
clone of the repository, besides those of
[Moving a folder into your own project](#moving-a-folder-into-your-own-project).

`gallery` shows one thing per example, next to the code that runs in
it: `npm run dev` in the root of the repository, then open
<http://localhost:5173/examples/gallery/>. `npm run gallery` writes the same
pages to `dist-gallery/`, as files for any static host, also below a path of it.
`LEFT_OUT` in `build/gallery.ts` names the examples that are not in there.
The folders below are whole projects to start from.

## A datafeed for your own server

[`websocket/datafeed.ts`](websocket/datafeed.ts) is one file to copy: history over HTTP and
live bars over a WebSocket. The messages that it expects are at its top, so change them to
those of your server. When the connection is lost or silent, the chart says "Not live", the
file connects again, and the chart loads what it has missed.

## Whole projects

The same small page six times: a live bitcoin chart in its own colors, with
volume and indicators, a choice of symbol and interval, the state of the chart
and its last error as text, and a button that removes the chart and puts it
back. Take the folder of your setup.

In a clone they run with the packages of the repository, so build those first, in its root. You need Node 22.18 or newer, and for the Angular example 22.22.3, 24.15 or 26
or newer:

```sh
npm ci && npm run build
```

| Folder                 | Start                                                                                                                              | What to copy                                                                                                                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`plain-js`](plain-js) | `python3 -m http.server 8000 --bind 127.0.0.1` in the root of the repository, then open <http://localhost:8000/examples/plain-js/> | `main.js`: the whole chart in one file. `datafeed.js` as the example of a datafeed                                                                                                         |
| [`vite`](vite)         | `cd examples/vite && npm install && npm run dev`                                                                                   | `src/main.ts`: the chart is loaded with `import()`, so the controls show first, and the indicators after it, so the prices do not wait for them                                            |
| [`react`](react)       | `cd examples/react && npm install && npm run dev`                                                                                  | `src/App.tsx`: the component comes from `@candlespan/react`. `src/modules.ts`: the modules, made once and outside of the components. The indicators load lazily                            |
| [`vue`](vue)           | `cd examples/vue && npm install && npm run dev`                                                                                    | `src/TraderChart.vue`: a component around `useChart` of `@candlespan/vue`. `src/modules.ts`: the modules, made once and outside of the components. The indicators load lazily              |
| [`svelte`](svelte)     | `cd examples/svelte && npm install && npm run dev`                                                                                 | `src/TraderChart.svelte`: a component around `chartAttachment` of `@candlespan/svelte`. `src/modules.ts`: the modules, made once and outside of the components. The indicators load lazily |
| [`angular`](angular)   | `cd examples/angular && npm install && npm start`                                                                                  | `src/app.ts`: the component comes from `@candlespan/angular`, with its modules in a field and its options in a `computed`. `src/notes.ts`: a component of yours in a panel of the chart    |

The other five have copies of the packages. After another build of candlespan run `npm ci`
in their folder.

Any static server works for `plain-js`. It has to serve the root of the
repository, because the import map points at `dist/` and `packages/indicators/dist/`.

### Keeping what a trader sets

All six keep it in this browser, with `localSaved` of `@candlespan/core/storage`: the
indicators and everything else that a trader sets in the chart, and the symbol,
the interval and the zoom. After a reload, and after "Hide chart" and "Show
chart", all of it is there again. `localSaved('you', 'main')` gets your id of the
trader and a name for the chart, and neither may ever change. In `react`,
`vue` and `svelte` there are two traders, and each has a chart of their own.

To keep it in an account, give the chart your own `saved` and `onSave` in place
of those of `localSaved`, see
[A place of your own](../docs/saving.md#a-place-of-your-own).

### Moving a folder into your own project

This needs no clone. Copy the folder (`vite`, `react`, `vue`, `svelte` or `angular`) out of the package:

```sh
cp -r node_modules/@candlespan/core/examples/react my-chart
```

`file:../..` in its `package.json` points nowhere there. So run one of these in the new folder,
and it takes the packages from npm. Without `@latest` npm keeps those paths:

```sh
npm install @candlespan/core@latest @candlespan/indicators@latest # vite
npm install @candlespan/core@latest @candlespan/react@latest @candlespan/indicators@latest # react
npm install @candlespan/core@latest @candlespan/vue@latest @candlespan/indicators@latest # vue
npm install @candlespan/core@latest @candlespan/svelte@latest @candlespan/indicators@latest # svelte
npm install @candlespan/core@latest @candlespan/angular@latest @candlespan/indicators@latest # angular
```

Then `npm run dev` shows it, and `npm start` the one for Angular. If the folder comes from a
clone, delete its `.npmrc` and `package-lock.json` first.

`plain-js` has no `package.json`. Run that command in another folder, copy
`node_modules/@candlespan/core/dist/` and `node_modules/@candlespan/indicators/dist/` into the
moved folder, as `core/` and `indicators/`, change the addresses in the import map of
`index.html` to `./core/` and `./indicators/`, and serve the folder.

The five `datafeed.ts` files are identical, and `plain-js/datafeed.js` is the
same datafeed in JavaScript. The rules they follow are in
[Datafeed](../docs/datafeed.md#rules).

Create the datafeed once and give it to all charts of the page: they share its
WebSocket. It opens with the first symbol, while the history loads, stays open
when a chart changes its symbol or interval, and closes 10 seconds after the
last chart is gone. It sends at most four messages in a second, because Binance
closes a connection that sends more than five. Look up the limit of your own
server. The `preconnect` line in the `index.html` files saves time on the first
request, so change its address together with the one in the datafeed.

One limit to know before you copy it: a server that answers the pings but stops
sending bars, for example for a pair halted while the page is open, goes
unnoticed, and the page still says "Live". Compare the event times of the
messages if your server can do that. And one stream that the server rejects ends
live data for every chart, because the datafeed reconnects and asks for it again.
Binance does not do that for a symbol it has resolved, but your server may.

**The market data comes from Binance's public API. Anyone who ships it has to
check Binance's terms.**

`npm run examples` in the root builds and checks all six without asking
Binance. It needs Chromium (`npx playwright install chromium`) and the network
for npm.

The other files next to this one are the page for developing candlespan itself
(`npm run dev`). It has all modules: volume, a few indicators and the
symbol search, which looks through Binance's own list of symbols (`symbols.ts`),
besides both themes and both languages. Four charts show the symbol that was
picked in one of them, and each keeps its own indicators, type and scale, also
after a reload. The symbol is in the address, so any name can be
tried: `?symbol=NOPE`.

`scripts.html`, on the same address, shows scripts of traders on a chart with made-up
prices: one that works, one that never ends, one with a mistake and one that looks
for a way out of its sandbox. Each can be blocked, and the sandbox taken away. "New
script" and "Edit" open an editor beside the chart. What is written there is kept in
this browser. Restart a dev server that ran during `npm install`: it does not find a new
package, and then a script cannot be saved ("does not provide an export named default").

`script-project` is a folder for somebody who writes scripts in VS Code, with a chart that
shows each one as soon as it is saved. Its README has the commands.

`server-study.html` shows an indicator that a server calculates, and what a trader sees
while that server is slow, fails or answers nonsense.
