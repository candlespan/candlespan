import { createChart } from '@candlespan/core';
import { contextMenu } from '@candlespan/context-menu';
import { customButton } from '@candlespan/core/custom-button';
import { events } from '@candlespan/events';
import { more } from '@candlespan/toolbar/more';
import { navigation } from '@candlespan/toolbar/navigation';
import { datafeed } from '../made-up-days.ts';
import { KINDS, MadeUpEvents } from './made-up-events.ts';

const source = new MadeUpEvents();

createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '1D',
  datafeed,
  modules: [
    events({
      source,
      // `rating` is a kind of this page. The others are ours.
      available: KINDS,
      looks: { rating: { label: 'Ratings', mark: 'R' } },
    }),
    customButton({ name: 'buy', label: 'Buy 5', onPress: () => source.buy(5) }),
    contextMenu(),
    navigation(),
    more(),
  ],
});
