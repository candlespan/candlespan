# The file that runs scripts

Scripts are experimental: until 1.0 every release can change them. **Nobody outside of the project
has audited this sandbox yet.** We have attacked it ourselves, and [what we know of](#what-it-protects-from)
is below. Have your own security team look at it before you give scripts to traders with real
accounts, and tell us of a hole in private: `SECURITY.md` of the repository on GitHub says how.

With `@candlespan/scripts`, a package of its own beside `@candlespan/core` and always in the
same version, your traders can show indicators that they, or others, have
written. Such code cannot be trusted, so it runs in one
HTML file of that package, `@candlespan/scripts/sandbox.html`, which the page opens in a
hidden iframe. Scripts run in Workers of that file and nowhere else. The file loads
nothing and sends nothing.

This page is for whoever runs the servers. You need not know the library.

## Serve it

Copy `node_modules/@candlespan/scripts/dist/sandbox.html` to your server, for example with
every build. Then four things have to be right:

| What                         | How                                                                                                                                                                      | If it is wrong                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| The file is a page           | `Content-Type: text/html`, and `Cache-Control: no-cache`, so that a new release arrives                                                                                  | An old file runs, or none                                         |
| Your page may open it        | `frame-src 'self'` in the Content Security Policy of **the page**, if it has one                                                                                         | The browser refuses the address, and the console names the policy |
| The file has no other policy | Send **no** `Content-Security-Policy` of your site with it, no `X-Frame-Options: DENY` and no `frame-ancestors 'none'`. It brings its own policy, which is stricter      | No script starts                                                  |
| An isolated page             | Only if your page sends `Cross-Origin-Embedder-Policy`: send with the file `Cross-Origin-Embedder-Policy: require-corp` and `Cross-Origin-Resource-Policy: cross-origin` | Nothing answers                                                   |

A trader reads "scripts are not available" in each of these cases, and the prices
and all other indicators go on.

nginx:

```nginx
location = /sandbox.html {
  root /srv/app;
  # One add_header here, and nginx takes none of those from outside of this block.
  add_header Cache-Control "no-cache";
  add_header X-Content-Type-Options "nosniff";
}
```

In Express, serve this file before `app.use(helmet(…))`, so that it gets none of its
headers, and give the policy of `helmet` the directive `frameSrc: ["'self'"]`.

The file can also lie on another host. Then `frame-src` has to name that host.

### Which headers work

Tried with the engines of Chrome, Firefox and Safari that Playwright 1.66 has, not
with Safari itself. "Strict" is `default-src 'none'; script-src 'self'; connect-src
'self'`.

| Your page                                                                | The file                                                                       | Scripts run                    |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------ |
| no policy                                                                | nothing                                                                        | yes                            |
| strict                                                                   | nothing                                                                        | **no**, `frame-src` is missing |
| strict with `frame-src 'self'`                                           | nothing                                                                        | yes                            |
| the same with `require-trusted-types-for 'script'; trusted-types 'none'` | nothing                                                                        | yes                            |
| strict with `frame-src 'self'`                                           | the policy of the page                                                         | **no**                         |
|                                                                          | `script-src 'self' 'unsafe-inline'`, or `worker-src 'self'`                    | **no**                         |
|                                                                          | `X-Frame-Options: DENY`, or `frame-ancestors 'none'`                           | **no**                         |
|                                                                          | `X-Frame-Options: SAMEORIGIN`, or `frame-ancestors 'self'`                     | yes                            |
|                                                                          | `require-trusted-types-for 'script'`, alone or with `trusted-types candlespan` | yes                            |
|                                                                          | the same with `trusted-types 'none'`                                           | **no**                         |
|                                                                          | the other usual headers of `helmet`                                            | yes                            |
| isolated, with `Cross-Origin-Embedder-Policy: require-corp`              | nothing                                                                        | **no**                         |
|                                                                          | `Cross-Origin-Embedder-Policy: require-corp`                                   | yes, but **not in Firefox**    |
|                                                                          | the same and `Cross-Origin-Resource-Policy: cross-origin`                      | yes                            |
| allows another host in `frame-src`                                       | nothing, on that host                                                          | yes                            |
| the same, isolated                                                       | `Cross-Origin-Embedder-Policy: require-corp`, on that host                     | **no**                         |
|                                                                          | the same and `Cross-Origin-Resource-Policy: cross-origin`                      | yes                            |

### Try it on your page

Paste this into the console of the browser while your page is open. The library is
not needed for it.

```ts
const frame = document.createElement('iframe');
frame.setAttribute('sandbox', 'allow-scripts');
frame.hidden = true;
addEventListener('message', ({ source, data }) => {
  if (source === frame.contentWindow) console.log(data.is, data.why ?? '');
});
frame.src = '/sandbox.html';
document.body.append(frame);
```

- `hello` within a second: all is right.
- `unusable worker`: a policy that your server sends with the file forbids Workers.
- `unusable origin`: the iframe was opened without its `sandbox` attribute.
- Nothing: the console names a policy, or the file was not found, or one of the
  headers above keeps it out.

The library says the same in `onError` of `scripts()`.

## A new release

Replace the file first, and the library after it. A newer file also runs pages with
an older library. An older file with a newer library can say "scripts are not
available".

## What it protects from

A script cannot reach the network, cookies, storage, your page, an order, the
account, another script, or the clock. It cannot make code of a text, and a run that
takes too long is ended. What runs is made in the sandbox of the text that your trader can
read, or of the last one that worked. If the stored defaults, labels or plots are not those of
that text, the script shows no value and its row says so. This is checked with programs that try each of it, in three engines, with every
release.

What it does not protect from:

- **Memory.** A script can take so much that the browser ends the iframe, and on a
  phone the page with it. With `crashNote` it is not started again without a
  question.
- **The processor.** Chrome lets some loops run on for up to two seconds after they
  were ended. As long as older bars can still be loaded, a run walks over the bars up to
  17 times to find out how many the script needs, each time with the whole of
  `limits.run`. Your page goes on meanwhile: it is another thread.
- **A script without a text.** With `source: null` nobody can read what runs. Your storage
  gives such scripts, so check there who may write one.
- **Wrong numbers.** A script can show whatever it calculates. Its row says
  "script", so that nobody takes it for a value of yours. Its lines and fills can also cover
  the candles, until the trader removes it.
- **Texts that mislead.** Names in a text with signs that nobody sees are refused. Letters of two
  alphabets that look alike are not, and a comment can say anything. The name and the author of a script
  come from your storage.
- **The iframe itself.** The browsers do not close WebRTC for it, and it could go to
  another address if your `frame-src` allows that one. No line of a trader runs
  there, only in the Workers, which can do neither.
- **A WebView of an app of yours.** What an app gives to the pages in it was not
  tried. Do that before you switch scripts on there.

## What you can set

All of these are options of `scripts()`:

- `blocked`: ids of scripts, or `'all'`. They stop at once in every chart, for the
  day on which one makes trouble.
- `limits`: `run`, how many milliseconds a script may take to walk over the bars once, 1000 by default. `lag`,
  how old the newest value may be, and `bars`, how many of the newest bars a script
  gets at most and are loaded for one: from 5000 to 50000, the default.
- `runs: 'close'`: only when a bar has closed, which saves the battery of a phone.
- `onScriptError`: mistakes of traders, for your support. Their `text` can hold words
  that a trader has written: show it as text and never as HTML.
- `onError`: what is wrong with your page, as a [`ChartError`](options.md#errors): the
  sandbox does not start, or your storage threw. Default: `console.error`.
- `crashNote`: remembers which script was on its first run when the page ended.

```ts
import { scripts } from '@candlespan/scripts';

export const mine = scripts({
  sandbox: '/sandbox.html',
  storage: { load: async () => [] },
  crashNote: {
    read: () => sessionStorage.getItem('scripts'),
    write: (note) => (note === null ? sessionStorage.removeItem('scripts') : sessionStorage.setItem('scripts', note)),
  },
  onScriptError: ({ id, line, text }) => console.info(id, line, text),
});
```
