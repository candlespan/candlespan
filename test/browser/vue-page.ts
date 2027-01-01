// The page of the Vue composables.
import * as Vue from 'vue';
import { renderToString } from 'vue/server-renderer';
import type { ModuleEntry } from '../../src/module-types.ts';
import { useChart, useChartContent, useChartState, type CustomChart } from '../../src/vue.ts';
import { canvasIn, countCharts, feed, look, propsOf, style, type App, type PageProps } from './wrapper-page.ts';

const { createApp, defineComponent, h, inject, nextTick, onMounted, onUnmounted, provide, shallowRef } = Vue;

/** One chart in a component that hands it its own props. `around` renders the component. */
function mount(given: Partial<PageProps> = {}, around = (chart: Vue.Component) => h(chart)) {
  const box = document.createElement('div');
  document.body.append(box);
  const seen = { charts: 0, parent: 0, component: 0 };
  countCharts(box, seen);
  const first = propsOf(given);
  const props = shallowRef<PageProps>(first);
  const shown = shallowRef(true);
  let used: ReturnType<typeof useChart<ModuleEntry>> | undefined;
  const Chart = defineComponent(() => {
    const host = shallowRef<HTMLElement | null>(null);
    used = useChart<ModuleEntry>(host, () => {
      seen.component++;
      const { className: _, style: __, ...options } = props.value;
      return options;
    });
    return () => {
      seen.parent++;
      return h('div', { ref: host, class: props.value.className, style: props.value.style });
    };
  });
  const app = createApp(defineComponent(() => () => (shown.value ? around(Chart) : null)));
  app.mount(box);
  return {
    box,
    seen,
    feed: first.datafeed,
    props: first as PageProps,
    ref: {
      get current() {
        return used!.chart.value;
      },
    },
    canvas: () => canvasIn(box),
    set(next: Partial<PageProps>, keep = true) {
      this.props = { ...(keep ? this.props : {}), ...next } as PageProps;
      props.value = this.props;
      return nextTick();
    },
    choose(next: Partial<PageProps>) {
      void this.set(next);
    },
    show(isShown: boolean) {
      shown.value = isShown;
      return this.set({});
    },
    unmount: () => app.unmount(),
  } satisfies App;
}

const News = defineComponent(
  ({ chart }: { chart: CustomChart }) => {
    const state = useChartState(chart);
    const user = inject<Vue.Ref<string>>('user');
    let isMounted = false;
    onMounted(() => {
      isMounted = true;
      window.news.push('mounted');
    });
    // Vue calls it also for a component whose first render has failed.
    onUnmounted(() => isMounted && window.news.push('unmounted'));
    const press = () => {
      throw new Error('a press');
    };
    return () => {
      if (window.newsFails) {
        throw new Error('no news');
      }
      return h('form', [
        h('output', `${state.value.symbol} for ${user!.value}`),
        h('input'),
        h('button', { type: 'button', onClick: press }, 'Fail'),
      ]);
    };
  },
  { props: ['chart'] },
);

/** A chart with a panel and a dialog that show `component`. */
function mountContent(_isStrict = false, component: Vue.Component = News) {
  const { customDialog, customPanel } = window.harness;
  let content!: ReturnType<typeof useChartContent>['content'];
  const Page = defineComponent((_, { slots }) => {
    const user = shallowRef('Ann');
    window.rename = (name) => (user.value = name);
    provide('user', user);
    const { content: own, Outlet } = useChartContent(component);
    content = own;
    return () => [slots.default!(), h(Outlet)];
  });
  // The page makes its content before the chart, which asks for it only when a panel opens.
  const modules = [
    ...look(),
    customPanel({ name: 'news', title: 'News', content: (...args) => content(...args) }),
    customDialog({ name: 'deposit', title: 'Deposit', content: (...args) => content(...args) }),
  ];
  return mount({ modules }, (chart) => h(Page, null, { default: () => h(chart) }));
}

const vue = { ...Vue, renderToString, useChart, useChartContent, mount, mountContent, feed, look, style };

declare global {
  interface Window {
    vue: typeof vue;
  }
}

window.vue = vue;
window.wrapper = vue;
