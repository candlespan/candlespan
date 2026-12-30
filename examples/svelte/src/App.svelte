<script lang="ts">
  import { createDatafeed } from './datafeed.ts';
  import TraderChart from './TraderChart.svelte';

  // One for all charts, and no `$state`: Svelte has nothing to observe in it.
  const datafeed = createDatafeed(window);
  let userId = $state('ann'); // from your login
</script>

<header>
  <label>
    Trader
    <select bind:value={userId}>
      {#each ['ann', 'bob'] as each (each)}<option>{each}</option>{/each}
    </select>
  </label>
</header>
<!-- With the key each trader has a chart of their own, and nothing of the one before. -->
{#key userId}
  <TraderChart {userId} {datafeed} />
{/key}
<footer>Market data from Binance's public API. Anyone who ships it has to check Binance's terms.</footer>
