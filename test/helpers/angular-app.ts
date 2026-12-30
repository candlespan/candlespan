// A page with a chart, for what a server makes of it and a browser takes over. Its first import brings the compiler of Angular.
import '@angular/compiler';
import { Component, provideZonelessChangeDetection, type ApplicationConfig, type Type } from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';
import { CandlespanChart, chartContent } from '../../src/angular.ts';
import type { ChartOptions } from '../../src/index.ts';

/** Not at once: hydration looks at whether it is on a server when it is asked for. */
export const config = (): ApplicationConfig => ({
  providers: [provideZonelessChangeDetection(), provideClientHydration()],
});

/** Written without `@`, which not every tool here reads as Angular means it. */
export function appWith(options: ChartOptions): Type<unknown> {
  const News = Component({ template: '<p>news</p>' })(class {});
  return Component({
    selector: 'app-root',
    imports: [CandlespanChart],
    template: `<p>{{ box.state()?.status ?? 'no chart yet' }}</p><candlespan-chart #box [options]="options" style="width: 800px; height: 500px" />`,
  })(
    class {
      readonly options = options;
      readonly content = chartContent(News as never);
    },
  );
}
