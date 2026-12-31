// Rendering on a server, where there is no DOM.
import { createRequire } from 'node:module';
import type { createElement } from 'react';
import type { renderToString } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { createDatafeed } from '../../../examples/react/src/datafeed.ts';
import { localSaved } from '../../../src/storage.ts';
import type { Datafeed } from '../../../src/types.ts';

const load = createRequire(import.meta.url);

/** The component and the renderer of this version. React 18 is installed under other names. */
async function react(suffix: '' | '-18') {
  const own = load.resolve('react');
  delete load.cache[own];
  const react = load(`react${suffix}`) as { version: string; createElement: typeof createElement };
  // Its react-dom asks for `react` as well.
  load.cache[own] = load.cache[load.resolve(`react${suffix}`)];
  vi.resetModules();
  vi.doMock('react', () => react);
  const { CandlespanChart } = await import('../../../src/react.ts');
  const server = load(`react-dom${suffix}/server`) as { renderToString: typeof renderToString };
  return { ...react, ...server, CandlespanChart };
}

afterEach(() => {
  vi.restoreAllMocks();
});

for (const [version, suffix] of [
  ['18', '-18'],
  ['19', ''],
] as const) {
  test(`renderToString gives one empty div and touches no DOM, React ${version}`, async () => {
    const logged = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    const { version: loaded, createElement, renderToString, CandlespanChart } = await react(suffix);
    expect(loaded.split('.')[0]).toBe(version);
    expect([typeof window, typeof document]).toEqual(['undefined', 'undefined']);
    const refuse = () => {
      throw new Error('a server has nothing to load');
    };
    const datafeed: Datafeed = { resolveSymbol: refuse, getBars: refuse, subscribeBars: refuse };
    const ref = vi.fn();
    const chart = createElement(CandlespanChart, {
      symbol: 'AAPL',
      interval: '1D',
      datafeed,
      onChange: refuse,
      onError: refuse,
      ref,
      className: 'chart',
      style: { height: 480 },
      timezone: 'UTC',
    });
    expect(renderToString(chart)).toBe('<div class="chart" style="height:480px"></div>');
    expect(ref).not.toHaveBeenCalled();
    for (const each of logged) {
      expect(each).not.toHaveBeenCalled();
    }
  });

  test(`with localSaved: one empty div, and nothing is touched, React ${version}`, async () => {
    const logged = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    const { createElement, renderToString, CandlespanChart } = await react(suffix);
    const refuse = () => {
      throw new Error('a server has nothing to load');
    };
    const datafeed: Datafeed = { resolveSymbol: refuse, getBars: refuse, subscribeBars: refuse };
    function TraderChart() {
      const mine = localSaved('ann', 'main');
      const { symbol, interval, barWidth } = mine.last ?? { symbol: 'AAPL', interval: '1D' as const };
      const at = { symbol, interval, ...(barWidth !== undefined && { barWidth }) };
      return createElement(CandlespanChart, {
        ...at,
        datafeed,
        saved: mine.saved,
        onSave: mine.save,
        onChange: mine.moved,
      });
    }
    expect(renderToString(createElement(TraderChart))).toBe('<div></div>');
    for (const each of logged) {
      expect(each).not.toHaveBeenCalled();
    }
  });
}

test('the datafeed of the examples can be made on a server, as the document for Next.js does, and asks for nothing', () => {
  const [fetch, WebSocket] = [vi.fn(), vi.fn()];
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('WebSocket', WebSocket);
  createDatafeed(globalThis);
  for (const each of [fetch, WebSocket]) {
    expect(each).not.toHaveBeenCalled();
  }
  vi.unstubAllGlobals();
});
