<script lang="ts">
  import type { Datafeed } from '../../../src/index.ts';
  import { customPanel } from '../../../src/custom-panel.ts';
  import { chartAttachment, chartContent } from '../../../src/svelte.ts';
  import { volume } from '../../../src/volume.ts';
  import News from './News.svelte';

  let { datafeed }: { datafeed: Datafeed } = $props();
  let symbol = $state('DEMO');
  const modules = [volume(), customPanel({ name: 'news', title: 'News', content: chartContent(News) })];
  const { attach, chart, state: now } = chartAttachment(() => ({ symbol, interval: '1m', datafeed, modules }));
</script>

<button onclick={() => (symbol = 'MSFT')}>MSFT</button>
<button onclick={() => $chart?.modules.volume?.set({ color: 'direction' })}>{$now?.status}</button>
<button onclick={() => $chart?.modules.news?.open()}>News</button>
<div style="height: 480px" {@attach attach}></div>
