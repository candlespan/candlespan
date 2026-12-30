import { createChart } from '@candlespan/core';
import {
  channel,
  drawings,
  fibonacci,
  horizontalLine,
  measure,
  ray,
  rectangle,
  regressionChannel,
  text,
  trendLine,
  verticalLine,
} from '@candlespan/drawings';
import { localSaved } from '@candlespan/core/storage';
import { datafeed } from '../made-up-days.ts';
import { startLesson } from './lesson.ts';

// Keeps what a trader draws in this browser, and where they were. Pass the id of your user, and a name for this chart. Neither may
// ever change. For your own server, store what `onSave` gets and give it back as `saved`.
const { saved, save, last, moved } = localSaved('drawings-example', 'main');

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  ...(last ?? { symbol: 'ACME', interval: '1D' }),
  datafeed,
  saved,
  onSave: save,
  onChange: moved,
  // Say it, or nobody knows why a line is gone the next day.
  onError: ({ code, message }) => (document.querySelector('#stored')!.textContent = `${code}: ${message}`),
  // The bar beside the chart has the tools in this order.
  modules: [
    drawings({
      available: [
        trendLine,
        horizontalLine,
        verticalLine,
        ray,
        channel,
        regressionChannel,
        rectangle,
        fibonacci,
        measure,
        text,
      ],
    }),
  ],
});

// Only for this page: the panel beside the chart, with what is stored of each drawing.
startLesson(chart, chart.modules.drawings!, save);
