# Coding agents

An agent such as Claude Code, Codex or Cursor writes better code for Candlespan when it reads the documentation of the
version that you have installed. It is on your disk: `@candlespan/core` has the guides in `docs/`, datafeeds and small
apps in `examples/`, and the types of everything in `dist/`.

## Tell your agent

An agent does not look into `node_modules` by itself. Put this into the `AGENTS.md` of your project, or into
`CLAUDE.md` or the rules of your editor:

```md
## Charts

The charts use Candlespan (`@candlespan/core`). Do not write its API from memory. Read the guides of the installed
version first, in `node_modules/@candlespan/core/docs/`:

- `datafeed.md` before you write or change a datafeed. `../examples/websocket/datafeed.ts` is one to start from.
- `using-modules.md` before you add volume, indicators, drawings or a menu, and then the guide of that module.
- `options.md` for options, state and error codes, `saving.md` for what a trader sets, `embedding.md` for the height,
  a Content Security Policy and tests in a browser.
- `react.md`, `vue.md`, `svelte.md` or `angular.md` if the page uses one of them.

Rules:

- All `@candlespan/*` packages have the same version. Install and update them together.
- The element of the chart needs a height, or nothing is drawn.
- Times are Unix milliseconds in UTC, prices are numbers, and bars come oldest first.
- `getBars` returns only bars older than `before`, and the open bar too when `before` is missing. An empty array means
  that there is no older history. After a failed request throw an error instead.
- Call `onDisconnect` when the live connection is lost and `onReconnect` when it is back. The chart then loads what it
  has missed. Without these calls an old price looks live.
- Create the datafeed and the modules once, not in each render. `chart.update({ modules })` takes the whole list, and
  what stays in it has to be the same object.
- Call `chart.destroy()` when the element goes away.
- Look for a module before you write a control of your own. Import nothing from `@candlespan/core/internal`.
```

Leave out what your project does not need.

## Without the package

- [candlespan.com/llms.txt](https://candlespan.com/llms.txt) lists all pages, with what each is about. Every page of the
  documentation, the API and the examples is there as plain Markdown too: put `index.md` behind its address.
- [Context7](https://context7.com/candlespan/candlespan) has the documentation for agents that ask it over MCP. The
  library is `/candlespan/candlespan`.

## What to check yourself

Code that compiles can still show a wrong price. After an agent has written your datafeed, go through the four steps
of [Check your feed](datafeed.md#check-your-feed) with your own server. They take some minutes. The two mistakes that nobody sees
at once are a connection that is lost without a word, and a
[server that sends only the open bar](datafeed.md#a-server-that-sends-only-the-open-bar).
