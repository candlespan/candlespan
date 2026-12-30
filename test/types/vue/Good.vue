<script setup lang="ts">
import { reactive, ref, useTemplateRef } from 'vue';
import type { Datafeed } from '../../../src/index.ts';
import { useChart, useChartContent } from '../../../src/vue.ts';
import { volume } from '../../../src/volume.ts';
import News from './News.vue';

const props = defineProps<{ datafeed: Datafeed }>();
const host = useTemplateRef('host');
const symbol = ref('DEMO');
const modules = [volume()];
const { chart, state } = useChart(host, () => ({
  symbol: symbol.value,
  interval: '1m',
  datafeed: props.datafeed,
  modules,
}));
const { Outlet } = useChartContent(News);
const store = reactive({ chart });
</script>

<template>
  <button @click="symbol = 'MSFT'">MSFT</button>
  <button @click="chart?.modules.volume?.set({ color: 'direction' })">{{ state?.status }}</button>
  <button @click="store.chart?.reload()">Reload</button>
  <div ref="host" style="height: 480px"></div>
  <Outlet />
</template>
