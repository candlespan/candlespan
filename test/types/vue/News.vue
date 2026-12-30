<script setup lang="ts">
import { useChartState, type CustomChart } from '../../../src/vue.ts';

const props = defineProps<{ chart: CustomChart }>();
const state = useChartState(props.chart);
</script>

<template>
  <button @click="chart.close()">{{ state.symbol }}</button>
</template>
