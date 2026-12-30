# The editor for scripts

Scripts are experimental: until 1.0 every release can change them.

With `@candlespan/scripts/editor` a trader writes an indicator in TypeScript, sees it on
the chart, changes it, and has it again after a reload.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { indicators, sma } from '@candlespan/indicators';
import { scripts } from '@candlespan/scripts';
import { scriptEditor } from '@candlespan/scripts/editor';
import { localScripts } from '@candlespan/core/storage';

declare const container: HTMLElement;
declare const datafeed: Datafeed;
declare const user: { id: string };

const mine = scripts({
  sandbox: '/sandbox.html',
  ...localScripts(user.id),
});
const chart = createChart(container, {
  symbol: 'ACME',
  interval: '1m',
  datafeed,
  modules: [
    indicators({ available: [sma, mine] }),
    scriptEditor({ scripts: mine, monaco: '/candlespan-monaco/index.html' }),
  ],
});
chart.modules.scriptEditor?.open(); // a new script, or open(id) for one of `mine.state.scripts`
```

- `@candlespan/scripts` is a package of its own, always in the same version as `@candlespan/core`. Its Polish texts are
  in `@candlespan/scripts/i18n/pl`: `language(pl, ofScripts)`. [The other languages](theme-and-language.md#languages) are there in the same way.
- `sandbox.html` is described in [The file that runs scripts](sandbox.md). Scripts run
  only there, also when they are tried before they are saved.
- The same file turns TypeScript into JavaScript, with [sucrase](https://github.com/alangpierce/sucrase),
  so your app installs no compiler.
- `localScripts` keeps the scripts in this browser. One user has them on one device, and
  the browser can delete them when its data is cleared. The last line of the editor says
  so, with "Export all" beside it. A press on it tells why, and asks the browser to keep the
  data. It also keeps what is not saved: a text that was being written when the page ended is
  there again.
- A page without an open editor loads nothing of it. For that your build has to keep
  `import()` as files of their own, as Vite and webpack do.
- `chart.modules.scriptEditor` has `open(id)`, `close()`, `isOpen` and `now`, the id of the script that is open.
  `watch(listener)` tells of a change of both, whoever made it. So a `place` in your page can go when the trader closes the editor:

```ts
import type { ScriptEditorApi } from '@candlespan/scripts/editor';

export function follow(editor: ScriptEditorApi, place: HTMLElement) {
  return editor.watch(() => (place.hidden = !editor.isOpen)); // returns what ends it
}
```

## What a trader does with their scripts

- **Find them.** The menu "Indicators" has "New script", and below "My scripts" also those
  that do not work yet. "Edit" stands in the legend row of a script. In the editor the name
  at the top is a list of all own scripts. Of two with the same name the younger one is shown
  as "Trend (2)".
- **Read yours.** A script with an `author` is yours: the trader cannot change it. In the list
  it stands below "From" and that name, and a press opens a copy that belongs to the trader. With
  `source: null` it is not in the list. That hides nothing, for its program is in the browser.
- **Look up a function.** "Functions" lists what a script can call and what a bar has, and a
  press puts it at the cursor. "Copy for an AI" there copies the rules, the types and three
  scripts that work as a text. The trader pastes it where they like: the editor sends nothing.
- **New, delete and earlier versions** are buttons beside the name. **Rename and export** are under "⋯". A new name is written into the text. "Delete" goes
  at once and has "Undo" until the editor is closed. A chart in another tab stops the script
  too, and its row says why.
- **Export and import.** One script is a `.ts`, all of them are one `scripts.json`. The file
  that `npm run build` writes in our starter project for VS Code can be imported too. A file
  with one script opens it, and nothing of it runs before a press. Of several the trader
  sees each text first. "Undo" takes back the whole import, but for scripts that were changed
  since. The editor says that a script from another person runs in a sandbox, and what it sees.

In an app a WebView often does nothing with a download. `onExport` gets name and text of the
file in place of it. `@candlespan/scripts/files` has `exportScripts` and `readScripts`, which
do the same without our editor.

## What a script can call

A new script begins as a small example, and the list at the top has more under "Examples".
With `examples: [first, second]` they are your own texts: a new script begins with the first.
The editor shows what each function does, with an example. All of them come from
`@candlespan/scripts/sdk`, are made in `start` and are called once for every bar:

|                       |                                                                      |
| --------------------- | -------------------------------------------------------------------- |
| Averages              | `sma` `ema` `wma` `wilder` `regression`                              |
| The last values       | `sum` `highest` `lowest` `deviation` `change` `swingHigh` `swingLow` |
| Strength and range    | `rsi` `trueRange` `atr`                                              |
| Events                | `crosses` `crossesAbove` `crossesBelow` `barsAgo` `keep`             |
| From the first bar on | `total`, only with `history: 'all'` in the script                    |

They give NaN, or false, until they have seen enough values. A script that calls one in an
`if`, twice, or with something else than it needs, stops with the line and the reason, and
draws no wrong number. The same bars give the same numbers in every browser.

A bar also has the calendar of the exchange, whatever clock the computer has: `date`,
`hour`, `minute`, `weekday`, and `newDay`, `newWeek` and `newMonth` for what begins anew. A
market that trades over midnight has its new day at midnight, in the middle of its trading.

## How many bars a script gets

The chart loads what a script needs, and not all of history. Nobody has to say how much that
is: the sandbox runs the script again from sixteen later bars, and looks from where on all of
these runs agree. Values before that are not shown, because with more history they would be
other ones. A script that names a day, a week or a month begins with the first whole one.

It starts with 5,000 bars, and loads more only if they are not enough. `limits.bars` of
`scripts()` is the most, 50,000 by default. Then the row says "needs more history than this
page allows".

**Some scripts have to say `history: 'all'`,** which loads everything up to that limit before
they run:

- a sum or a counter that never starts again, such as `total`: volume from the first bar on,
  rising bars minus falling ones. Without it `total` stops with a line that says so. One that
  you count in a variable of your own loads bars until the limit;
- the highest price of all time;
- something that happens more rarely than once in some thousand bars, and is remembered from
  then on. The sixteen runs can all miss it, so the first value may be missing or wrong until
  the trader scrolls back. Then the row says "values have changed with older bars".

Averages, `rsi`, `atr`, a trailing stop and the high of yesterday need no such line, also when
they are written by hand.

## What it can draw

Each entry of `plots` is one of these, in the colors that the trader has picked:

|           |                                                                                                               |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| `line`    | A line through the values.                                                                                    |
| `points`  | A dot for each value, for a stop that follows the price.                                                      |
| `columns` | From the zero line, for a pane of its own.                                                                    |
| `mark`    | An arrow above or below a bar, with a text of up to 40 characters: `return { turn: isHigh ? 'High' : null }`. |

`ahead` and `back` draw a line or dots some bars later or earlier. A mark for what is known
only later, as `swingHigh` is, has `back`, and the row says that it was drawn later. While the
bar at which it was found is open, its arrow is hollow and the row says "not confirmed yet".

A bar can have a color of its own: return `{ value, color: 'up' }` in place of the number, or
`{ text, color: 'up' }` for a mark, with the name of a color input. The example "Turning
points" has such a line and marks.

`fills` are areas between two lines. `description` stands below the name of the script in
the menu.

## Earlier versions

Every press of "Save" stores a version. If the newest one has an error, the charts keep the one
before, and "Go back to version 3" beside the reason restores its text. What the trader has set
in the form of an indicator stays when a default changes in the text, and the editor says so.

"Earlier versions" beside the name shows the older texts with their dates, and "Restore" makes
one of them the newest version. A text that was not saved becomes a version of its own first,
so nothing gets lost by it.

The browser keeps 21 texts of a script: the newest eleven, and before them the last one of
a day rather than each try of it. After "Delete" they stay until another script is deleted.

## Your own storage

`storage` takes the place of the one of `localScripts`. `load` and `save` are enough to write
scripts. Without `remove` there is no "Delete", and without `earlier` no "Earlier versions".

```ts
import {
  scripts,
  type EarlierText,
  type ScriptStorage,
  type StoreAnswer,
  type StoredScript,
} from '@candlespan/scripts';
import { localScripts } from '@candlespan/core/storage';

declare const user: { id: string };

async function ask<T>(method: string, path = '', script?: StoredScript, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/users/${user.id}/scripts${path}`, { method, body: JSON.stringify(script), signal });
  if (!response.ok) throw new Error(`${response.status}`);
  return (await response.json()) as T;
}

const storage: ScriptStorage = {
  load: (signal) => ask<StoredScript[]>('GET', '', undefined, signal),
  save: (script) => ask<StoreAnswer>('PUT', `/${script.id}`, script),
  remove: (id, versionId) => ask<StoreAnswer>('DELETE', `/${id}?version=${versionId}`),
  // [{ version, at, source }] of what was saved, `at` in Unix milliseconds.
  earlier: (id, signal) => ask<EarlierText[]>('GET', `/${id}/history`, undefined, signal),
};
export const onServer = scripts({
  sandbox: '/sandbox.html',
  storage,
  // A text that is not saved yet stays in this browser.
  unsent: localScripts(user.id).unsent,
});
```

Your server has two duties:

1. **Who.** The user in the address is the one who has signed in, or it refuses. It also
   refuses to change a script that belongs to somebody else.
2. **Which version.** It stores a script only over the version that `basedOn` names, or over
   nothing if that is null, and answers `'done'`. Otherwise it changes nothing and answers
   `{ newer }` with the script that is there, or null. `remove` does the same with its
   `version`. Comparing and storing have to be one step, or one of two tabs loses its text.

`{ refused: { text } }` is for a limit of yours. The trader reads the text.

`unsent` keeps what is not saved over the end of the page, also after a crash. It is written
with every change, so it stays on the device: `read` and `write` answer at once. With `null`
such a text ends with the page. Then the editor says so, and the browser asks before the page
closes.

### Scripts that are in the browser already

If your traders have written scripts with `localScripts` before you had a server, wrap your
storage in `copyScripts` of `@candlespan/core/storage`:

```ts
import type { ScriptStorage } from '@candlespan/scripts';
import { copyScripts } from '@candlespan/core/storage';

declare const user: { id: string };
declare const onYourServer: ScriptStorage;

export const storage = copyScripts(user.id, onYourServer); // the id that `localScripts` had
```

- Each script of this browser that your server does not have is sent to it with `save`, one
  after the other. It has `basedOn: null`, so your server refuses it if the script is there
  already: nothing is written over, and nothing comes twice.
- The trader sees all scripts from the first moment. One that your server refuses still runs.
  The editor says that it is only in this browser yet, and why. It is tried again with the
  next page, and when the trader saves it.
- In the browser everything stays as it was, with the earlier texts. When the trader deletes a
  script, it goes from both places. If it is deleted on another device, it does not come back.
- With `'guest'` or another name that is not of one trader, the first one who signs in gets
  the scripts. On a shared computer that can be the wrong person.

`examples/script-server.ts` in our repository is a whole server for the lines above, about
100 lines of Node with its built-in SQLite. Start it with `node`, or copy it and put in your
session and your database. What it stores is a text of a trader: it never runs it, and
neither should you.

## On a phone

While the text has the focus, the editor takes the whole window above the keyboard. A new
line begins as far in as the one before, and further in behind a bracket. Everything but
completion and the marks while typing is there: what is wrong is said after "Save".

## The large editor

Without `monaco` the text field is a plain one. That also stays on a phone, in a place
narrower than 420 px, and while the large one is loading. The large editor is Monaco,
with completion and with mistakes marked while one types. It stands in a frame, so your
page needs only `frame-src 'self'` in its policy, and its styles and keys are not those
of your page.

It is a folder of the package, about 2.2 MB when it is loaded for the first time. Copy it with
every build, as you copy the sandbox:

```sh
cp -r node_modules/@candlespan/scripts/dist/monaco public/candlespan-monaco
```

Serve it

- from the origin of your page. Anywhere else the plain field stays, and `onError` says why,
- with `X-Frame-Options: SAMEORIGIN` or `frame-ancestors 'self'`, not with `DENY`,
- without the policy of your page. `index.html` brings its own, which is stricter.

No script of a trader runs in this frame. It shows a text, and it takes messages only
from the page around it.

The files of Monaco are trusted code of your page, as our library is. They come from the
same origin, so what is in them could reach the page. Take them from the package, and let
nobody else write to that folder.
