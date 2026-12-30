<!-- As docs/svelte.md shows it: an error that comes after the first rendering. -->
<script lang="ts">
  import type { CustomChart } from '../../../src/svelte.ts';
  import Late from './Late.svelte';

  let { chart }: { chart: CustomChart } = $props();
</script>

<svelte:boundary onerror={(error) => chart.fail(error)}>
  <Late />
</svelte:boundary>
