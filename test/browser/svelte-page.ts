// The page of the Svelte attachment.
import { flushSync, hydrate, mount as render, unmount } from 'svelte';
// @ts-expect-error it has no types: only what the compiler writes uses it
import * as internal from 'svelte/internal/client';
import { get } from 'svelte/store';
import type { AttachedChart } from '../../src/svelte.ts';
import Own from './svelte/Own.svelte';
import Page from './svelte/Page.svelte';
import Whole from './svelte/Whole.svelte';
import { canvasIn, countCharts, feed, look, propsOf, style, type App, type PageProps } from './wrapper-page.ts';

interface PageExports extends AttachedChart {
  set(props: PageProps): void;
  show(isShown: boolean): void;
}

function mount(given: Partial<PageProps> = {}, hasNews = false) {
  const box = document.createElement('div');
  document.body.append(box);
  const seen = { charts: 0, parent: 0, component: 0 };
  countCharts(box, seen);
  const first = propsOf(given);
  const page = render(Page, { target: box, props: { first, seen, hasNews } }) as unknown as PageExports;
  flushSync();
  return {
    box,
    seen,
    feed: first.datafeed,
    props: first as PageProps,
    ref: {
      get current() {
        return get(page.chart);
      },
    },
    canvas: () => canvasIn(box),
    set(next: Partial<PageProps>, keep = true) {
      this.props = { ...(keep ? this.props : {}), ...next } as PageProps;
      page.set(this.props);
      flushSync();
    },
    choose(next: Partial<PageProps>) {
      this.props = { ...this.props, ...next };
      page.set(this.props);
    },
    show(isShown: boolean) {
      page.set(this.props);
      page.show(isShown);
      flushSync();
    },
    unmount: () => unmount(page),
  } satisfies App;
}

// @ts-expect-error as above
const allowLegacy = () => import('svelte/internal/flags/legacy');

const svelte = {
  internal: internal as object,
  allowLegacy,
  Own,
  Whole,
  render,
  hydrate,
  unmount,
  flushSync,
  get,
  mount,
  mountContent: () => mount({}, true),
  feed,
  look,
  style,
};

declare global {
  interface Window {
    svelte: typeof svelte;
    fade?: number; // of an element that leaves the page, in milliseconds
  }
}

window.svelte = svelte;
window.wrapper = svelte;
