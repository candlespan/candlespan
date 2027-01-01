// Rendering on a server, where there is no DOM.
import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import Own from '../../browser/svelte/Own.svelte';
import { SERVER_HTML } from '../../helpers/svelte-html.ts';

test('a component with a chart gives its empty element, asks for no options and touches no DOM', () => {
  const logged = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
  expect([typeof window, typeof document]).toEqual(['undefined', 'undefined']);
  const refuse = () => {
    throw new Error('a server has nothing to load');
  };
  const datafeed = { resolveSymbol: refuse, getBars: refuse, subscribeBars: refuse };
  expect(render(Own, { props: { datafeed, style: 'width: 800px; height: 500px;' } }).body).toBe(SERVER_HTML);
  for (const each of logged) {
    expect(each).not.toHaveBeenCalled();
  }
});
