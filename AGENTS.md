# For coding agents

This is the repository of Candlespan, an open source WebGL chart library in TypeScript. Read
[CONTRIBUTING.md](CONTRIBUTING.md) first: it has the setup, all commands and the rules for the code.
To use the library in a project of your own, read [docs/coding-agents.md](docs/coding-agents.md) instead.

- Before you say that a change is done, run `npm run check` and `npm test`, and the browser tests of what you have changed:
  `npm run test:browser -- NAME.spec.ts`.
- After a change of a type that pages use, run `npm run api` and commit what it writes.
- A sample in `docs/` or `README.md` is compiled and run by the tests. Change it together with the code.
- A new text on the chart needs its translation in every language of `src/i18n/`.
- At most 500 lines per file. No new runtime dependency.
- Do not make a test pass with a longer timeout, a retry or a skip. Find out what it waits for.
