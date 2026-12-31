// The page of the Angular component. Angular compiles the templates here in the browser: the first import brings its compiler.
// That an app builds with the package is the business of test/examples.ts.
import '@angular/compiler';
import * as ng from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { CandlespanChart, chartContent, chartState, type CustomChart } from '../../src/angular.ts';
import type { ModuleEntry } from '../../src/module-types.ts';
import { canvasIn, countCharts, feed, look, propsOf, style, type App, type PageProps } from './wrapper-page.ts';

const { Component, computed, Directive, inject, InjectionToken, Input, input, signal } = ng;

const hasZone = 'Zone' in window;
/** What reached the handler of the app while `window.catches` is on. Otherwise it is in the console. */
const caught: string[] = [];
class Handler extends ng.ErrorHandler {
  override handleError(error: unknown): void {
    if (window.catches) {
      caught.push(String((error as Error).message ?? error));
    } else {
      super.handleError(error);
    }
  }
}

const app = await createApplication({
  providers: [
    hasZone ? ng.provideZoneChangeDetection() : ng.provideZonelessChangeDetection(),
    { provide: ng.ErrorHandler, useClass: Handler },
  ],
});

/** What the decorators of an app do. `inputs` are signals. */
function component<T extends ng.Type<unknown>>(type: T, options: ng.Component, inputs: string[] = []): T {
  for (const name of inputs) {
    Input({ isSignal: true, alias: name, required: true } as ng.Input)(type.prototype as object, name);
  }
  return Component(options)(type) as T;
}

const newBox = () => document.body.appendChild(document.createElement('div'));

/** Adds a component to the page, which has rendered when this returns. */
function start(type: ng.Type<unknown>, box = newBox()): { box: HTMLElement; end(): void } {
  const host = box.appendChild(document.createElement('div'));
  const ref = act(() => app.bootstrap(type, host));
  return { box, end: () => act(() => ref.destroy()) };
}

/** Runs something as an event handler of the page does, and renders. */
function act<T>(run: () => T): T {
  // Leaving the zone renders.
  if (hasZone) {
    return app.injector.get(ng.NgZone).run(run);
  }
  // Angular asks for a frame of its own when a signal changes. The tests count those of the chart.
  const { frameRequests } = window;
  const result = run();
  window.frameRequests = frameRequests;
  app.tick();
  return result;
}

/** One chart in a component that hands it its own options. `modulesOf` runs in a field of that component. */
function mount(given: Partial<PageProps> = {}, modulesOf?: () => ModuleEntry[], providers: ng.Provider[] = []) {
  const seen = { charts: 0, parent: 0, component: 0 };
  const first = propsOf(given);
  const props = signal<PageProps>(first);
  const shown = signal(true);
  let last: CandlespanChart | undefined;

  /** Angular calls ngDoCheck when it renders the template that this stands in. */
  class Seen {
    constructor() {
      last = inject(CandlespanChart);
    }
    ngDoCheck() {
      seen.parent++;
    }
  }
  Directive({ selector: '[seen]' })(Seen);
  class Parent {
    readonly modules = modulesOf?.();
    readonly props = props;
    readonly options = computed(() => {
      seen.component++;
      const { className: _, style: __, ...options } = props();
      return { ...options, ...(this.modules && { modules: this.modules }) };
    });
  }
  const template =
    '<candlespan-chart seen [options]="options()" [class]="props().className" [style]="props().style" />';
  component(Parent, { selector: 'app-parent', imports: [CandlespanChart, Seen], template, providers });
  class Root {
    readonly shown = shown;
  }
  const box = newBox();
  countCharts(box, seen);
  const { end } = start(
    component(Root, { selector: 'app-root', imports: [Parent], template: '@if (shown()) { <app-parent /> }' }),
    box,
  );
  return {
    box,
    seen,
    feed: first.datafeed,
    props: first as PageProps,
    ref: {
      get current() {
        return last?.chart() ?? null;
      },
    },
    canvas: () => canvasIn(box),
    set(next: Partial<PageProps>, keep = true) {
      this.props = { ...(keep ? this.props : {}), ...next } as PageProps;
      act(() => props.set(this.props));
    },
    show(isShown: boolean) {
      act(() => {
        shown.set(isShown);
        props.set(this.props);
      });
    },
    choose(next: Partial<PageProps>) {
      this.props = { ...this.props, ...next };
      props.set(this.props);
    },
    unmount() {
      end();
      box.replaceChildren();
    },
  } satisfies App;
}

const USER = new InjectionToken<ng.Signal<string>>('user');

class News {
  readonly chart = input.required<CustomChart>();
  readonly state = chartState(this.chart);
  readonly user = inject(USER);
  private readonly gone = inject(ng.DestroyRef);
  readonly isBroken = signal(false);
  constructor() {
    window.breakNews = () => act(() => this.isBroken.set(true));
    window.moveNews = (symbol) => act(() => this.chart().update({ symbol }));
  }
  check() {
    if (window.newsFails || this.isBroken()) {
      throw new Error('no news');
    }
  }
  press() {
    throw new Error('a press');
  }
  ngAfterViewInit() {
    // Angular calls it also for a component whose template has failed.
    if (window.newsFails) {
      return;
    }
    window.news.push('mounted');
    this.gone.onDestroy(() => window.news.push('unmounted'));
  }
}
component(
  News,
  {
    selector: 'app-news',
    template: `{{ check() }}<form><output>{{ state().symbol }} for {{ user() }}</output><input><button type="button" (click)="press()">Fail</button></form>`,
  },
  ['chart'],
);

function mountContent(): App {
  const { customDialog, customPanel } = window.harness;
  const user = signal('Ann');
  window.rename = (name) => act(() => user.set(name));
  const modules = () => {
    const content = chartContent(News);
    return [
      ...look(),
      customPanel({ name: 'news', title: 'News', content }),
      customDialog({ name: 'deposit', title: 'Deposit', content }),
    ];
  };
  return mount({}, modules, [{ provide: USER, useValue: user }]);
}

const angular = {
  ...ng,
  CandlespanChart,
  chartContent,
  chartState,
  app,
  act,
  caught,
  component,
  start,
  hasZone,
  mount,
  mountContent,
  feed,
  look,
  style,
};

declare global {
  interface Window {
    angular: typeof angular;
    /** Whether a test looks at `angular.caught`. */
    catches: boolean;
    breakNews(): void;
    /** Another symbol from the panel, as a button in it does. */
    moveNews(symbol: string): void;
  }
}

window.angular = angular;
window.wrapper = angular;
