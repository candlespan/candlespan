// Rendering on a server, where there is no DOM.
import { expect, test, vi } from 'vitest';
import { rendered } from '../../helpers/angular-server.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';

test('a component with a chart gives its empty element, asks the datafeed for nothing and touches no DOM', async () => {
  const logged = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
  expect([typeof window, typeof document]).toEqual(['undefined', 'undefined']);
  const datafeed = new FakeDatafeed();
  const told = vi.fn();
  const html = await rendered(
    { symbol: 'AAPL', interval: '1D', datafeed, onChange: told, onError: told, onSave: told },
    '<app-root></app-root>',
  );
  expect(html).toContain('no chart yet');
  expect(html).toMatch(/<candlespan-chart [^>]*style="[^"]*display: ?block[^"]*"[^>]*><\/candlespan-chart>/);
  expect(datafeed.calls).toEqual([]);
  expect(told).not.toHaveBeenCalled();
  for (const each of logged) {
    expect(each).not.toHaveBeenCalled();
  }
});
