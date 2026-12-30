import type { Chart, ChartError, ChartState, Datafeed, Interval } from '@candlespan/core';
import { CandlespanChart } from '@candlespan/react';
import { localSaved } from '@candlespan/core/storage';
import { useCallback, useState } from 'react';
import { createDatafeed } from './datafeed.ts';
import { modules } from './modules.ts';

const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const INTERVALS: Interval[] = ['1m', '5m', '15m', '1h', '4h', '1D', '1W'];
const LABELS: Record<ChartState['status'], string> = {
  loading: 'Loading',
  ready: 'Live',
  empty: 'No data',
  failed: 'Failed',
};
const textOf = ({ status, live }: ChartState) => (status === 'ready' && !live ? 'Not live' : LABELS[status]);

export function App() {
  // Not in the render: the chart compares it by identity, and a new one loads everything again.
  const [datafeed] = useState(() => createDatafeed(window));
  const [userId, setUserId] = useState('ann'); // from your login
  return (
    <>
      <header>
        <label>
          Trader{' '}
          <select value={userId} onChange={(event) => setUserId(event.target.value)}>
            {['ann', 'bob'].map((each) => (
              <option key={each}>{each}</option>
            ))}
          </select>
        </label>
      </header>
      {/* With the key each trader has a chart of their own, and nothing of the one before. */}
      <TraderChart key={userId} userId={userId} datafeed={datafeed} />
      <footer>Market data from Binance's public API. Anyone who ships it has to check Binance's terms.</footer>
    </>
  );
}

function TraderChart({ userId, datafeed }: { userId: string; datafeed: Datafeed }) {
  // What this trader sets, in this browser. 'main' names this chart.
  const [mine] = useState(() => localSaved(userId, 'main'));
  // Where the trader was, unless the lists do not have that any more.
  const [symbol, setSymbol] = useState(() => SYMBOLS.find((each) => each === mine.last?.symbol) ?? 'BTCUSDT');
  const [interval, setInterval] = useState(() => INTERVALS.find((each) => each === mine.last?.interval) ?? '1m');
  const [shown, setShown] = useState(true);
  const [state, setState] = useState<ChartState | null>(null); // null without a chart
  const [error, setError] = useState('');

  // onChange starts with the first change. Gets null when the chart goes.
  const showState = useCallback((chart: Chart | null) => setState(chart && chart.state), []);
  const onError = (error: ChartError) => {
    console.warn(error);
    setError(`Last error: ${error.message}`);
  };

  return (
    <>
      <header>
        <label>
          Symbol{' '}
          <select value={symbol} onChange={(event) => (setSymbol(event.target.value), setError(''))}>
            {SYMBOLS.map((each) => (
              <option key={each}>{each}</option>
            ))}
          </select>
        </label>
        <label>
          Interval{' '}
          <select value={interval} onChange={(event) => (setInterval(event.target.value as Interval), setError(''))}>
            {INTERVALS.map((each) => (
              <option key={each}>{each}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => (setShown(!shown), setError(''))}>
          {shown ? 'Hide chart' : 'Show chart'}
        </button>
      </header>
      <p>
        <span role="status">{state ? textOf(state) : !shown && 'Closed'}</span>
        {/* While the chart has failed, `message` says why. */}
        <span role="alert">{state?.message ?? error}</span>
      </p>
      {shown ? (
        <CandlespanChart
          ref={showState}
          className="chart"
          symbol={symbol}
          interval={interval}
          datafeed={datafeed}
          modules={modules}
          barWidth={mine.last?.barWidth}
          saved={mine.saved}
          onSave={mine.save}
          onChange={(state) => (mine.moved(state), setState(state))}
          onError={onError}
        />
      ) : (
        <div className="chart" />
      )}
    </>
  );
}
