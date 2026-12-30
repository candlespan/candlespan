<script lang="ts">
  import type { ChartState, Datafeed, Interval } from '@candlespan/core';
  import { localSaved } from '@candlespan/core/storage';
  import { chartAttachment } from '@candlespan/svelte';
  import { untrack } from 'svelte';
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

  let { userId, datafeed }: { userId: string; datafeed: Datafeed } = $props();

  // What this trader sets, in this browser. 'main' names this chart. The key in App.svelte brings a new one for another trader.
  const mine = untrack(() => localSaved(userId, 'main'));
  // Where the trader was, unless the lists do not have that any more.
  let symbol = $state(SYMBOLS.find((each) => each === mine.last?.symbol) ?? 'BTCUSDT');
  let interval = $state(INTERVALS.find((each) => each === mine.last?.interval) ?? '1m');
  let shown = $state(true);
  let error = $state('');

  // `state` needs another name here: `$state` is a rune of Svelte.
  const { attach, state: now } = chartAttachment(() => ({
    symbol,
    interval,
    datafeed,
    modules,
    barWidth: mine.last?.barWidth,
    saved: mine.saved,
    onSave: mine.save,
    onChange: mine.moved,
    onError(last) {
      console.warn(last);
      error = `Last error: ${last.message}`;
    },
  }));
</script>

<header>
  <label>
    Symbol
    <select bind:value={symbol} onchange={() => (error = '')}>
      {#each SYMBOLS as each (each)}<option>{each}</option>{/each}
    </select>
  </label>
  <label>
    Interval
    <select bind:value={interval} onchange={() => (error = '')}>
      {#each INTERVALS as each (each)}<option>{each}</option>{/each}
    </select>
  </label>
  <button type="button" onclick={() => ((shown = !shown), (error = ''))}>{shown ? 'Hide chart' : 'Show chart'}</button>
</header>
<p>
  <span role="status">{$now ? textOf($now) : shown ? '' : 'Closed'}</span>
  <!-- While the chart has failed, `message` says why. -->
  <span role="alert">{$now?.message ?? error}</span>
</p>
{#if shown}
  <div class="chart" {@attach attach}></div>
{:else}
  <div class="chart"></div>
{/if}
