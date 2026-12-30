# @candlespan/scripts

Scripts of traders for the charts of `@candlespan/core`: indicators in TypeScript that run in a
sandbox, and an editor for them. Experimental: until 1.0 every release can change it, and nobody
outside of the project has audited the sandbox yet.

A package of its own, so that a page without scripts neither installs nor audits it. The
sandbox has [ses](https://github.com/endojs/endo) and [sucrase](https://github.com/alangpierce/sucrase) in it, whose licenses stand in the file.

[Documentation](https://candlespan.com/docs/script-editor/) · [API](https://candlespan.com/api/scripts/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/indicators @candlespan/scripts
cp node_modules/@candlespan/scripts/dist/sandbox.html public/
cp -r node_modules/@candlespan/scripts/dist/monaco public/candlespan-monaco
```

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { indicators, sma } from '@candlespan/indicators';
import { localScripts } from '@candlespan/core/storage';
import { scripts } from '@candlespan/scripts';
import { scriptEditor } from '@candlespan/scripts/editor';

export function show(container: HTMLElement, datafeed: Datafeed, user: { id: string }) {
  const mine = scripts({ sandbox: '/sandbox.html', ...localScripts(user.id) });
  return createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [
      indicators({ available: [sma, mine] }),
      scriptEditor({ scripts: mine, monaco: '/candlespan-monaco/index.html' }),
    ],
  });
}
```

`datafeed` gives the chart your prices. A whole page, with made-up
prices to begin with, is in [A first chart](https://candlespan.com/docs/first-chart/).

The second folder is the large editor, with completion and marked mistakes. Without it and `monaco`
the editor is a plain text field.

- `@candlespan/scripts/files` writes scripts into a file and reads them.
- `@candlespan/scripts/run` runs a script in Node, without the sandbox: only for scripts that you have read.
- `@candlespan/scripts/sdk` is what a script imports, with its types: `import { ema, script } from '@candlespan/scripts/sdk'`.
- `@candlespan/scripts/script-globals` has the types of what else a script has, for a `tsconfig.json` without those of a page.
- `@candlespan/scripts/i18n/pl` has the Polish texts of the editor: `language(pl, ofScripts)`. Ten more languages are there in the same way, such as `i18n/de`.

All options are in [The editor for scripts](https://candlespan.com/docs/script-editor/), [The sandbox](https://candlespan.com/docs/sandbox/) and
[Scripts on your own server](https://candlespan.com/docs/scripts-on-your-server/). The same texts are in `node_modules/@candlespan/core/docs/`.

It needs `@candlespan/core` in exactly its own version, because the packages share code that no page
imports. All of them come out together, so update them at once.
