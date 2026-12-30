<script lang="ts">
  import { chartState, type CustomChart } from '../../../src/svelte.ts';

  let { chart }: { chart: CustomChart } = $props();
  const now = $derived(chartState(chart));
</script>

<button onclick={() => chart.close()}>{$now.symbol}</button>
