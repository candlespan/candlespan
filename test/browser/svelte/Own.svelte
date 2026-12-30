<!-- State of all kinds around a chart, as a page may have it. The tests change it through what is exported. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { ChartState, Readout, SavedChart } from '../../../src/index.ts';
  import type { ModuleEntry } from '../../../src/module-types.ts';
  import type { Datafeed } from '../../../src/types.ts';
  import { chartAttachment, chartContent } from '../../../src/svelte.ts';
  import Safe from './Safe.svelte';

  let {
    datafeed: feed,
    modules: list = [],
    style,
  }: { datafeed: Datafeed; modules?: ModuleEntry[]; style: string } = $props();
  // Deep proxies, which $state makes of plain objects and lists.
  // svelte-ignore state_referenced_locally
  let options = $state<{ symbol: string; timezone?: string; datafeed: Datafeed; modules: ModuleEntry[] }>({
    symbol: 'AAPL',
    datafeed: {
      ...feed,
      resolveSymbol: (...args) => feed.resolveSymbol(...args),
      getBars: (...args) => feed.getBars(...args),
      subscribeBars: (...args) => feed.subscribeBars(...args),
    },
    modules: list,
  });
  let other = $state(0);
  let failed = $state('');
  let told = $state<ChartState>();
  let price = $state<Readout | null>();
  let key = $state(0);
  export const counts = { asked: 0, states: 0 };
  export const seen: string[] = [];
  export const saves: SavedChart[] = [];
  export const {
    attach,
    chart,
    state: snapshot,
  } = chartAttachment<ModuleEntry>(() => {
    counts.asked++;
    return {
      ...{
        symbol: options.symbol,
        interval: '1D',
        datafeed: options.datafeed,
        modules: options.modules,
        timezone: options.timezone,
      },
      onChange: (now) => void (told = now),
      onReadout: (now) => void (price = now),
      onSave: (now) => void saves.push(now),
      onError: ({ code }) => void (failed = `${code} ${other}`), // reads what is not an option
    };
  });
  export const safe = chartContent(Safe);
  export const change = (next: Partial<typeof options>) => void Object.assign(options, next);
  export const count = () => void other++;
  /** Another element, or the one before if that is still there. */
  export const show = (next: number) => void (key = next);
  export const heard = () => [told?.symbol, price?.symbol];
  const slowly = () => ({ duration: window.fade ?? 0, css: (t: number) => `opacity: ${t}` });
  onMount(() => {
    seen.push(`mounted ${$chart?.state.symbol}`);
    return () => seen.push(`gone ${$chart?.state.symbol}`);
  });
  $effect(() => {
    void $snapshot;
    counts.states++;
  });
</script>

<p>{other} {$snapshot?.status} {told?.live} {failed}</p>
{#key key}
  <div {style} out:slowly {@attach attach}></div>
{/key}
