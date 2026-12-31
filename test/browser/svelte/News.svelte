<script lang="ts">
  import { getContext, onMount } from 'svelte';
  import { chartState, type CustomChart } from '../../../src/svelte.ts';

  let { chart }: { chart: CustomChart } = $props();
  const now = $derived(chartState(chart));
  const user = getContext<{ name: string }>('user');
  onMount(() => {
    window.news.push('mounted');
    return () => window.news.push('unmounted');
  });
  if (window.newsFails) {
    throw new Error('no news');
  }
</script>

<form>
  <output>{$now.symbol} for {user.name}</output>
  <input />
</form>
