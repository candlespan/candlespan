<script lang="ts">
  import type { Datafeed } from '../../../src/index.ts';
  import { chartAttachment } from '../../../src/svelte.ts';
  import { volume } from '../../../src/volume.ts';

  let { datafeed }: { datafeed: Datafeed } = $props();
  const {
    attach,
    chart,
    state: now,
  } = chartAttachment(() => ({ symbol: 'DEMO', interval: '1m', datafeed, modules: [volume()] }));
</script>

<!-- svelte-check has no comment for a template that expects an error, but this one works in an expression. -->
<button
  onclick={() => {
    // @ts-expect-error not enabled
    $chart?.modules.orders?.open();
  }}
>
  Orders
</button>
<button
  onclick={() => {
    // @ts-expect-error no such color
    $chart?.modules.volume?.set({ color: 'no' });
  }}
>
  Color
</button>
<p>
  {
    // @ts-expect-error no price is in it
    $now?.price
  }
</p>
<div {@attach attach}></div>
