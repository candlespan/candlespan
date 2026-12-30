<!-- One object with all options, which the page changes in place. -->
<script lang="ts">
  import type { ModuleEntry } from '../../../src/module-types.ts';
  import type { Datafeed } from '../../../src/types.ts';
  import { chartAttachment } from '../../../src/svelte.ts';

  let { datafeed, modules, style }: { datafeed: Datafeed; modules: ModuleEntry[]; style: string } = $props();
  // svelte-ignore state_referenced_locally
  export const options = $state({ symbol: 'AAPL', interval: '1D', datafeed, modules });
  export const { attach, chart } = chartAttachment<ModuleEntry>(() => options);
</script>

<div {style} {@attach attach}></div>
