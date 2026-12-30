import { eightLiveCharts, laterStudies, liveTick, panning, type OnError } from './scenarios.ts';
import { scriptRows } from './script-rows.ts';

/** Fails as soon as a chart reports an error, also while the scenario still waits for that chart. */
async function run<T>(name: string, scenario: (onError: OnError) => Promise<T>): Promise<T> {
  try {
    return await new Promise((resolve, reject) => scenario(reject).then(resolve, reject));
  } catch (error) {
    throw new Error(`${name}: ${(error as Error).message}`);
  }
}

async function runAll() {
  return {
    browser: new URLSearchParams(location.search).get('browser'),
    panning: await run('panning', panning),
    eightLiveCharts: await run('eightLiveCharts', eightLiveCharts),
    scriptRows: await run('scriptRows', scriptRows),
    panningWithModules: await run('panningWithModules', (onError) => panning(onError, true)),
    openBarTick: await run('openBarTick', (onError) => liveTick(onError, false)),
    openBarTickOfOwn: await run('openBarTickOfOwn', (onError) => liveTick(onError, false, true)),
    newBarTick: await run('newBarTick', (onError) => liveTick(onError, true)),
    laterStudies: await run('laterStudies', laterStudies),
  };
}

const result = await runAll().catch((error: Error) => ({ error: error.message }));
void fetch(`/result${location.search}`, { method: 'POST', body: JSON.stringify(result) });
