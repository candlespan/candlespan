// The page of the React component. One server gives it the current React, a second one React 18.
import * as React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { ModuleEntry } from '../../src/module-types.ts';
import {
  CandlespanChart,
  useChartContent,
  useChartState,
  type CandlespanChartProps,
  type CustomChart,
} from '../../src/react.ts';
import type { Chart } from '../../src/types.ts';
import { Ledger } from '../../templates/ledger-react/Ledger.tsx';
import { canvasIn, countCharts, feed, look, propsOf, style, type App, type PageProps } from './wrapper-page.ts';

type Props = CandlespanChartProps<ModuleEntry>;

const { createContext, createElement, useContext, useEffect, useMemo, useState } = React;

/** Renders into a new element of the page. `seen.charts` counts the charts that are created in it. */
function mountTree(tree: React.ReactNode, seen: { charts: number }) {
  const box = document.createElement('div');
  document.body.append(box);
  countCharts(box, seen);
  const root = createRoot(box);
  /** Its effects have run when this returns. */
  const render = (tree: React.ReactNode) => flushSync(() => root.render(tree));
  render(tree);
  return {
    box,
    render,
    renderLater: (tree: React.ReactNode) => root.render(tree),
    unmount: () => flushSync(() => root.unmount()),
  };
}

interface Surroundings {
  wrap?(tree: React.ReactElement): React.ReactElement;
  /** Runs in the component around the chart, so it can use hooks. Returns what the chart gets. */
  useProps?(props: Props): Props;
}

/** One chart, kept in `ref`, in a component that hands it its own props. */
function mount(given: Partial<Props> = {}, { wrap = (tree) => tree, useProps = (props) => props }: Surroundings = {}) {
  const ref: { current: Chart<ModuleEntry> | null } = { current: null };
  const seen = { charts: 0, parent: 0, component: 0 };
  let shown = true;
  function Parent({ chart }: { chart: Props }) {
    seen.parent++;
    const onRender = () => void seen.component++;
    return createElement(React.Profiler, { id: 'chart', onRender }, createElement(CandlespanChart, useProps(chart)));
  }
  const tree = (chart: Props) => createElement(React.Fragment, null, shown && wrap(createElement(Parent, { chart })));
  const props = propsOf(given as Partial<PageProps>);
  const first: Props = { ref, ...given, ...props };
  const { box, render, renderLater, unmount } = mountTree(tree(first), seen);
  return {
    box,
    ref,
    feed: props.datafeed,
    seen,
    unmount,
    props: first as Props & PageProps,
    canvas: () => canvasIn(box),
    set(props: Partial<Props>, keep = true) {
      this.props = { ...(keep ? this.props : {}), ...props } as Props & PageProps;
      render(tree(this.props));
    },
    choose(props: Partial<PageProps>) {
      this.props = { ...this.props, ...props };
      renderLater(tree(this.props));
    },
    show(isShown: boolean) {
      shown = isShown;
      this.set({});
    },
  } satisfies App;
}

const User = createContext('nobody');
const Modules = createContext<ModuleEntry[]>([]);

function News({ chart }: { chart: CustomChart }) {
  const { symbol } = useChartState(chart);
  const user = useContext(User);
  const [text, setText] = useState('');
  useEffect(() => {
    window.news.push('mounted');
    return () => void window.news.push('unmounted');
  }, []);
  if (window.newsFails) {
    throw new Error('no news');
  }
  return createElement(
    'form',
    null,
    createElement('output', null, `${symbol} for ${user}`),
    createElement('input', { value: text, onChange: (event) => setText(event.target.value) }),
  );
}

function PageWithNews({ children }: { children?: React.ReactNode }) {
  const { customDialog, customPanel } = window.harness;
  const [user, setUser] = useState('Ann');
  window.rename = setUser;
  const [content, portal] = useChartContent((chart) => createElement(News, { chart }));
  const modules = useMemo(
    () => [
      ...look(),
      customPanel({ name: 'news', title: 'News', content }),
      customDialog({ name: 'deposit', title: 'Deposit', content }),
    ],
    [content],
  );
  return createElement(
    React.Fragment,
    null,
    createElement(Modules.Provider, { value: modules }, children),
    createElement(User.Provider, { value: user }, portal),
  );
}

function mountContent(isStrict = false) {
  const wrap = (tree: React.ReactNode) =>
    createElement(isStrict ? React.StrictMode : React.Fragment, null, createElement(PageWithNews, null, tree));
  return mount({}, { wrap, useProps: (props) => ({ ...props, modules: useContext(Modules) }) });
}

/** An error boundary to put around a chart, and what reached it. */
function boundary() {
  const caught: string[] = [];
  class Boundary extends React.Component<{ children?: React.ReactNode }> {
    override state = { failed: false };
    static getDerivedStateFromError = () => ({ failed: true });
    override componentDidCatch(error: Error) {
      caught.push(`${error.name} ${error.message}`);
    }
    override render() {
      return this.state.failed ? 'sorry' : this.props.children;
    }
  }
  return { caught, wrap: (tree: React.ReactElement) => createElement(Boundary, null, tree) };
}

const react = {
  ...React,
  flushSync,
  CandlespanChart,
  Ledger,
  mountTree,
  useChartContent,
  useChartState,
  mount,
  mountContent,
  boundary,
  feed,
  look,
  style,
};

declare global {
  interface Window {
    react: typeof react;
  }
}

window.react = react;
window.wrapper = react;
