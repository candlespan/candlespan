# The template Ledger for React

The same page as [`ledger`](../ledger/README.md), as a component:

```sh
npm install @candlespan/core @candlespan/react @candlespan/chart-types @candlespan/indicators @candlespan/toolbar
cp -r node_modules/@candlespan/core/templates/ledger-react src/chart
cp node_modules/@candlespan/core/examples/react/src/datafeed.ts src/datafeed.ts
```

The second file has live prices of Binance, to begin with. **Anyone who ships them has to check
Binance's terms.** Then `src/App.tsx` is:

```tsx
import type { SymbolSearch } from '@candlespan/toolbar/symbol-search';
import { Ledger } from './chart/Ledger';
import { createDatafeed } from './datafeed';

const datafeed = createDatafeed(window);
// Yours asks your server. These are three pairs that the datafeed knows.
const pairs = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const search: SymbolSearch = async (text) =>
  pairs.filter((symbol) => symbol.includes(text.toUpperCase())).map((symbol) => ({ symbol }));

export default function App() {
  return (
    <div style={{ height: '100dvh' }}>
      <Ledger datafeed={datafeed} search={search} symbol="BTCUSDT" />
    </div>
  );
}
```

It fills the height of the element around it. What to change where, the rail at the
left and updates are in the [other README](../ledger/README.md), with `Ledger.tsx` in
place of `ledger.ts`.
