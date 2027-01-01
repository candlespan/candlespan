import type { Bar } from '@candlespan/core';
import { at, clock, type MadeUpServer } from './made-up-server.ts';

export const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;

const closeAt = (bars: readonly Bar[], time: number) => bars.find((bar) => bar.time === time)?.close;

export function addToLog(what: string): void {
  const log = element('#log');
  log.append(Object.assign(document.createElement('li'), { textContent: what }));
  log.scrollTop = log.scrollHeight;
}

/** One row for each candle from 10:00 on: what the server knows, what it has answered, and what the chart has. */
export function showTable({ bars, answer }: MadeUpServer, inChart: readonly Bar[]): void {
  element('#answer').textContent = answer ? `History, ${answer.state}` : 'History';
  const rows = [0, 1, 2, 3].map((minute) => {
    const time = at(minute);
    const [truth, shown] = [closeAt(bars, time), closeAt(inChart, time)];
    const isWrong = shown !== truth;
    const inWords = !isWrong ? shown : shown === undefined ? 'missing' : `${shown}, old`;
    const row = document.createElement('tr');
    for (const [i, text] of [clock(time), truth, closeAt(answer?.bars ?? [], time), inWords].entries()) {
      const cell = document.createElement(i ? 'td' : 'th');
      if (!i) {
        cell.setAttribute('scope', 'row');
      }
      cell.textContent = String(text ?? '–');
      row.append(cell);
    }
    row.lastElementChild!.classList.toggle('wrong', isWrong);
    return row;
  });
  element('#rows').replaceChildren(...rows);
}
