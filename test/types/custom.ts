// Buttons of the page: their names are keys of the chart.
import { createChart, type Datafeed } from '../../src/index.ts';
import { contextMenu, customMenuItem } from '../../src/context-menu.ts';
import { customButton } from '../../src/custom-button.ts';
import { customDialog } from '../../src/custom-dialog.ts';
import { customPanel } from '../../src/custom-panel.ts';

declare const datafeed: Datafeed;

const withButton = createChart(document.body, {
  symbol: 'A',
  interval: '1m',
  datafeed,
  modules: [
    customButton({
      name: 'deposit',
      label: 'Deposit',
      onPress: ({ state }, signal) => fetch(state.symbol, { signal }),
    }),
  ],
});
withButton.modules.deposit?.update({ disabled: true, icon: undefined });
// @ts-expect-error: there is no such button
withButton.modules.deposits;
// @ts-expect-error: the name stays
withButton.modules.deposit?.update({ name: 'other' });
// @ts-expect-error: a button without a name for who cannot see it
customButton({ name: 'help', icon: 'M0 0', onPress() {} });

const withContent = createChart(document.body, {
  symbol: 'A',
  interval: '1m',
  datafeed,
  modules: [
    customPanel({
      name: 'news',
      title: 'News',
      button: { label: 'Headlines', place: 'top' },
      open: true,
      content(element, { state, watch, onCleanup, signal }) {
        onCleanup(watch(({ symbol }) => (element.textContent = symbol + state.interval)));
        return () => void signal.aborted;
      },
    }),
    () =>
      Promise.resolve(
        customDialog({
          name: 'deposit',
          title: 'Deposit',
          button: false,
          content() {},
          beforeClose: async () => false,
        }),
      ),
  ],
});
withContent.modules.deposit?.open();
withContent.modules.news?.update({ width: 300, button: false });
// @ts-expect-error: a panel closes without asking
customPanel({ name: 'news', title: 'News', content() {}, beforeClose: () => true });
// @ts-expect-error: it is read, not set
withContent.modules.news!.isOpen = false;

const withMenu = createChart(document.body, {
  symbol: 'A',
  interval: '1m',
  datafeed,
  modules: [
    contextMenu({
      change: ({ title, groups, place }) =>
        title || place.area === 'plot' ? groups : [{ items: [{ key: 'a', label: 'A', run() {} }] }],
    }),
    customMenuItem({
      name: 'alert',
      label: 'Alert',
      where: ({ price }) => price !== null,
      onPress: ({ state }, { price }, signal) => fetch(`${state.symbol}/${price}`, { signal }),
    }),
  ],
});
withMenu.modules.alert?.update({ label: 'Alert here', icon: undefined });
// @ts-expect-error: there is no such item
withMenu.modules.alerts;
// @ts-expect-error: the name stays
withMenu.modules.alert?.update({ name: 'other' });
// @ts-expect-error: an item without a text
customMenuItem({ name: 'help', onPress() {} });
// @ts-expect-error: `change` returns the groups
contextMenu({ change() {} });
