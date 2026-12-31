// The panel beside the chart: the ends of each drawing as they are stored, another symbol, and a storage that fails.
import type { Chart } from '@candlespan/core';
import type { SavedHere } from '@candlespan/core/storage';
import type { DrawingsApi } from '@candlespan/drawings';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const [list, empty, stored, symbols] = [
  element<HTMLTableElement>('list'),
  element('empty'),
  element('stored'),
  element('symbols'),
];
const [fail, reload] = [element<HTMLInputElement>('fail'), element('reload')];

export function startLesson(chart: Chart, drawings: DrawingsApi, save: SavedHere['save']): void {
  // Your code sees what a trader does, and can do the same: add, change, select and remove.
  drawings.watch(() => {
    const all = drawings.now.drawings;
    const rows = all.flatMap(({ name, drawing: { points } }) =>
      points.map(({ time, price }, i) => {
        const row = document.createElement('tr');
        if (i === 0) {
          row.append(
            Object.assign(document.createElement('th'), {
              scope: 'rowgroup',
              rowSpan: points.length,
              textContent: name,
            }),
          );
        }
        // A day has no hours: its time is midnight in UTC.
        for (const text of [new Date(time).toISOString().slice(0, 10), price.toFixed(2)]) {
          row.insertCell().textContent = text;
        }
        return row;
      }),
    );
    list.tBodies[0]!.replaceChildren(...rows);
    list.hidden = !all.length;
    empty.hidden = !list.hidden;
  });

  function showSymbol(): void {
    for (const button of symbols.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.textContent === chart.state.symbol));
    }
  }
  for (const button of symbols.querySelectorAll('button')) {
    button.onclick = () => {
      chart.update({ symbol: button.textContent! });
      showSymbol();
    };
  }
  showSymbol();

  const storing: typeof save = (now, before) => {
    save(now, before);
    stored.textContent = 'Stored in this browser.';
  };
  const failing = () => {
    throw new Error('this is the simulated failure');
  };
  chart.update({ onSave: storing });
  fail.onchange = () => {
    stored.textContent = fail.checked ? 'Now change a drawing, or draw one.' : '';
    // With another `onSave` the chart tries again what was not stored.
    chart.update({ onSave: fail.checked ? failing : storing });
  };
  reload.onclick = () => location.reload();
}
