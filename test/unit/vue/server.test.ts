// Rendering on a server, where there is no DOM.
import { expect, test, vi } from 'vitest';
import { createSSRApp, defineComponent, h, shallowRef } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { useChart, useChartContent } from '../../../src/vue.ts';

test('a component with a chart gives its empty element, asks for no options and touches no DOM', async () => {
  const logged = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
  expect([typeof window, typeof document]).toEqual(['undefined', 'undefined']);
  const getOptions = vi.fn();
  const found: unknown[] = [];
  const Page = defineComponent(() => {
    const host = shallowRef<HTMLElement | null>(null);
    const { chart, state } = useChart(host, getOptions);
    const { Outlet } = useChartContent(defineComponent(() => () => h('p', 'news')));
    found.push(chart.value, state.value);
    return () => [h('div', { ref: host, style: 'height:480px' }), h(Outlet)];
  });
  // The comments are of Vue: they mark where a list begins and ends.
  expect(await renderToString(createSSRApp(Page))).toBe(
    '<!--[--><div style="height:480px"></div><!--[--><!--]--><!--]-->',
  );
  expect(getOptions).not.toHaveBeenCalled();
  expect(found).toEqual([null, null]);
  for (const each of logged) {
    expect(each).not.toHaveBeenCalled();
  }
});
