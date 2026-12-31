import { createChart } from '@candlespan/core';
import { view } from '@candlespan/core/view';
import { at, MadeUpServer } from './made-up-server.ts';
import { addToLog, element, showTable } from './page.ts';
import { nextStep, type Step } from './steps.ts';

const buttons = [...document.querySelectorAll<HTMLElement>('[data-step]')];
const modes = [...document.querySelectorAll<HTMLElement>('[data-failures]')];

/** A new server and a new chart. `failures`: so many requests for history fail after the connection is back. */
function start(failures: number) {
  const place = element('#chart').appendChild(document.createElement('div'));
  let show = () => {}; // while the chart is made there is nothing to show
  const server = new MadeUpServer(failures, (what) => {
    if (what) {
      addToLog(what);
    }
    show();
  });

  const chart = createChart(place, {
    symbol: 'ACME',
    interval: '1m',
    // Yours goes here. It calls `onDisconnect` and `onReconnect`, and the chart asks for what it has missed.
    datafeed: server.datafeed,
    modules: [view()],
    onChange: () => show(), // "Not live" comes and goes
    onError: () => {}, // the list says already which request has failed. Send these to your log
  });
  const loaded = chart.modules.view!.bars;

  show = () => {
    // What the chart has, and not what the server has sent.
    const bars = loaded.now?.bars ?? [];
    const { live } = chart.state;
    showTable(server, bars);
    element('#state').textContent =
      `Connection: ${server.isConnected ? 'open' : 'lost'}. Chart: ${live ? 'live' : 'not live'}.`;

    const closes = [server.bars, bars].map((all) => all.filter(({ time }) => time >= at(0)).map(({ close }) => close));
    const { text, next } = nextStep(server, closes[0]!, closes[1]!, live);
    if (element('#next').textContent !== text) {
      element('#next').textContent = text;
    }
    // Not `disabled`, or whoever uses the keyboard would lose the place.
    for (const button of buttons) {
      button.ariaDisabled = String(button.dataset.step !== next);
    }
  };
  // At once, and after each new or changed bar.
  loaded.watch(show);

  return {
    server,
    end() {
      show = () => {};
      chart.destroy(); // calls what `subscribeBars` has returned
      place.remove();
    },
  };
}

let failures = 0;
let run = start(failures);

function restart() {
  element('#log').replaceChildren();
  run.end();
  run = start(failures);
}

for (const button of buttons) {
  button.onclick = () => {
    if (button.ariaDisabled !== 'true') {
      run.server[button.dataset.step as Step]?.();
    }
  };
}
element('#reset').onclick = restart;
for (const mode of modes) {
  mode.onclick = () => {
    failures = Number(mode.dataset.failures);
    for (const each of modes) {
      each.ariaPressed = String(each === mode);
    }
    restart();
  };
}
