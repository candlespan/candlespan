# Contributing

Bugs, ideas and changes are welcome. For anything larger than a fix please open an issue
first, so that we agree on what it should do before you write it.

## Setup

You need Node 22.18 or newer.

```sh
npm install
npm run dev # http://localhost:5173/examples/gallery/ and http://localhost:5173/examples/
```

The core is the root of the repository, and each folder of `packages/` is a package that a
page can leave out. All sources are in `src/`. One build makes all packages:
`build/packages.ts` gives each file to its package.

## Tests

```sh
npm run check                  # types, mistakes that oxlint knows (.oxlintrc.jsonc), and the format
npm run format                 # writes the format (.oxfmtrc.jsonc) of every file, documents too
npm test                       # unit tests, and the samples and links in the documents
npm run build                  # writes dist/ and packages/*/dist/
npx playwright install         # once, for the commands below
npm run test:browser           # Chromium, Firefox, WebKit. Compares pictures on macOS only
npm run test:container         # the same with Docker, with pictures too: equal on every machine
npm run size                   # of every entry point, fails when the core is above 65 kB gzip, or a size in README.md is off by more than 1 kB
npm run bundle                 # what an app loads: fails when code of a module comes too early, twice or unused
npm run package                # after a build: installs the packages in empty apps and checks types and imports
npm run api                    # builds and writes api/, the types that pages use
npm run examples               # builds and checks the six examples. Angular needs Node 22.22.3, 24.15 or 26
npm run gallery                # writes the example pages as static files to dist-gallery/
npm run perf -- chart chromium # performance report
npm run mutation -- --mutate src/scale/view.ts # breaks the code in small ways and lists what no unit test notices
```

`npm test -- test/unit/docs.test.ts` and `npm run test:browser -- input-pointer.spec.ts --project=chromium`
run one file.

## What a pull request needs

The check **CI ok** is green when all of these are:

- types, linter, format, unit tests, sizes, packages, examples, and the browser tests with their pictures. A pull request
  runs them in Chromium. Firefox and WebKit follow in the merge queue, and a failure there takes the pull request out of it:
  run the tests of what you have changed in all three before, with `npm run test:browser -- NAME.spec.ts`
- `mutation`: breaks the lines of `src/` that you changed in small ways, one at a time. Unit tests have to
  notice 75% of those that they run, and one alone never fails. `node test/mutation-changed.ts origin/main` does the same with what you have
  committed, and writes a page with the details to `reports/mutation/`. If one changes nothing that anybody could notice, write
  `// Stryker disable next-line all: why` above the line. A line that no unit test runs is only a notice: then a browser
  test should check it. A line whose format alone is new does not count.
- `dependencies`: no new package with a known security hole
- `workflows`: no mistake in `.github/`

`npm run perf` is not part of it. CodeQL looks for security mistakes in a check of its own.

`npm run package` fails with a diff when a type that pages use is not as in `api/`. If you meant
the change, run `npm run api` and commit what it writes.

A picture that a test compares has a `-darwin.png` from macOS and a `-linux.png` from the
container. A change of the look needs both. `npm run test:container -- --update-snapshots`
writes the second one. Without a Mac say so in the pull request, and we add the first.

## Rules for the code

Tests check many of these.

- Everything besides the candles is a module with an entry point of its own, `src/x.ts` and
  `src/x/`. The core imports no module, and a module imports only what an author outside of
  this repository gets, the pure helpers, `src/controls/` and its own files.
- What touches the outside world, such as a datafeed, a clock, `fetch` or WebGL, comes in
  through the constructor or a parameter.
- `npm run format` writes the format, with semicolons, and `npx oxlint --fix` the braces of each `if` and loop. There is no other rule of style, and nothing to talk about in a review.
- One reason to change per file, tests included.
- TypeScript in strict mode, ES modules, `.ts` in relative imports, no runtime dependency.
- No `eval`, no injected `<style>` or `<script>`. Importing a module touches neither
  `window` nor `document`.
- A wrong price, a silent gap or an old price that looks live is the worst that can happen.
  Prefer an error that can be seen.
- Each new text has a translation in the table of its package, in every language of `src/i18n/`: the compiler finds what is missing.
- A fix comes with a test that fails without it.
- Write all of it yourself or take it from a source whose license allows that. Copy nothing
  from other charting libraries, neither code nor types nor documents.
- Code, comments and documents are in plain English with short sentences.

## A release

Only the maintainer can.

Open a pull request with what `npm run raise -- 0.1.4` writes, and with the part `## 0.1.4` in `CHANGELOG.md`. **Its merge is the
release**: the workflow Release starts by itself when the version on `main` has changed. It runs CI again, publishes all packages to npm,
makes the tag and the release on GitHub, and opens a pull request in [candlespan-docs](https://github.com/candlespan/candlespan-docs).
That one merges itself when its checks are green, and then the website goes online.

If a job fails, choose "Re-run failed jobs": what is on npm already is left out. If the checks of the website fail, for example because a
new guide is missing in its `pages.ts`, push the fix to the branch of that pull request. If the release needs a fix in this
repository first, merge the fix and press "Run workflow" in Actions, Release.

## License of what you send

Candlespan is under the [Apache License 2.0](LICENSE). By sending a change you say that you may
give it away, and that it comes under the same license, as its section 5 says.
