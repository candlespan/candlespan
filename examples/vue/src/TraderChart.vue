<script setup lang="ts">
import type { ChartState, Datafeed, Interval } from '@candlespan/core';
import { localSaved } from '@candlespan/core/storage';
import { useChart } from '@candlespan/vue';
import { ref, useTemplateRef, watch } from 'vue';
import { modules } from './modules.ts';

const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const INTERVALS: Interval[] = ['1m', '5m', '15m', '1h', '4h', '1D', '1W'];
const LABELS: Record<ChartState['status'], string> = {
  loading: 'Loading',
  ready: 'Live',
  empty: 'No data',
  failed: 'Failed',
};
const textOf = ({ status, live }: ChartState) => (status === 'ready' && !live ? 'Not live' : LABELS[status]);

const props = defineProps<{ userId: string; datafeed: Datafeed }>();

// What this trader sets, in this browser. 'main' names this chart.
const mine = localSaved(props.userId, 'main');
// Where the trader was, unless the lists do not have that any more.
const symbol = ref(SYMBOLS.find((each) => each === mine.last?.symbol) ?? 'BTCUSDT');
const interval = ref(INTERVALS.find((each) => each === mine.last?.interval) ?? '1m');
const shown = ref(true);
const error = ref('');
watch([symbol, interval, shown], () => (error.value = ''), { flush: 'sync' }); // before the chart reports anything new

const box = useTemplateRef('box');
const { state } = useChart(box, () => ({
  symbol: symbol.value,
  interval: interval.value,
  datafeed: props.datafeed,
  modules,
  barWidth: mine.last?.barWidth,
  saved: mine.saved,
  onSave: mine.save,
  onChange: mine.moved,
  onError(last) {
    console.warn(last);
    error.value = `Last error: ${last.message}`;
  },
}));
</script>

<template>
  <header>
    <label>
      Symbol
      <select v-model="symbol">
        <option v-for="each in SYMBOLS" :key="each">{{ each }}</option>
      </select>
    </label>
    <label>
      Interval
      <select v-model="interval">
        <option v-for="each in INTERVALS" :key="each">{{ each }}</option>
      </select>
    </label>
    <button type="button" @click="shown = !shown">{{ shown ? 'Hide chart' : 'Show chart' }}</button>
  </header>
  <p>
    <span role="status">{{ state ? textOf(state) : shown ? '' : 'Closed' }}</span>
    <!-- While the chart has failed, `message` says why. -->
    <span role="alert">{{ state?.message ?? error }}</span>
  </p>
  <div v-if="shown" ref="box" class="chart"></div>
  <div v-else class="chart"></div>
</template>
