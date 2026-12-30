<script setup lang="ts">
import { ref } from 'vue';
import { createDatafeed } from './datafeed.ts';
import TraderChart from './TraderChart.vue';

// One for all charts, and no `ref`: Vue has nothing to observe in it.
const datafeed = createDatafeed(window);
const userId = ref('ann'); // from your login
</script>

<template>
  <header>
    <label>
      Trader
      <select v-model="userId">
        <option v-for="each in ['ann', 'bob']" :key="each">{{ each }}</option>
      </select>
    </label>
  </header>
  <!-- With the key each trader has a chart of their own, and nothing of the one before. -->
  <TraderChart :key="userId" :user-id="userId" :datafeed="datafeed" />
  <footer>Market data from Binance's public API. Anyone who ships it has to check Binance's terms.</footer>
</template>
