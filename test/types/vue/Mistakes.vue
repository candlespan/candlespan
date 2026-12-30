<script setup lang="ts">
import { useTemplateRef } from 'vue';
import type { Datafeed } from '../../../src/index.ts';
import { useChart } from '../../../src/vue.ts';
import { volume } from '../../../src/volume.ts';

const props = defineProps<{ datafeed: Datafeed }>();
const host = useTemplateRef<HTMLDivElement>('host');
const { chart, state } = useChart(host, () => ({
  symbol: 'DEMO',
  interval: '1m',
  datafeed: props.datafeed,
  modules: [volume()],
}));
</script>

<template>
  <!-- @vue-expect-error not enabled -->
  <button @click="chart?.modules.orders?.open()">Orders</button>
  <!-- @vue-expect-error no such color -->
  <button @click="chart?.modules.volume?.set({ color: 'no' })">Color</button>
  <p>
    <!-- @vue-expect-error no price is in it -->
    {{ state?.price }}
  </p>
  <div ref="host"></div>
</template>
