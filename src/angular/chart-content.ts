import {
  ApplicationRef,
  computed,
  createComponent,
  effect,
  EnvironmentInjector,
  inject,
  Injector,
  NgZone,
  signal,
  type InputSignal,
  type Signal,
  type Type,
} from '@angular/core';
import type { Content, CustomChart } from '../controls/content.ts';
import type { ChartState } from '../index.ts';

/**
 * A component of the page in a panel or a dialog of the chart. It gets the input `chart`, and finds the services of the
 * component that calls this, which has to be where `inject()` works, as in a field.
 */
export function chartContent(component: Type<{ chart: InputSignal<CustomChart> }>): Content {
  const environmentInjector = inject(EnvironmentInjector);
  const elementInjector = inject(Injector);
  const app = inject(ApplicationRef);
  const zone = inject(NgZone);
  // Back into the zone, because the chart runs outside of it.
  return (element, chart) =>
    zone.run(() => {
      const hostElement = element.appendChild(document.createElement('div'));
      // Not before Angular is done with the check that it comes from.
      const onError = (error: unknown) => queueMicrotask(() => chart.fail(error));
      // Before Angular 22.3 it does not know `onError`, and its ErrorHandler gets what fails after the first rendering.
      const ref = createComponent(component, { environmentInjector, elementInjector, hostElement, onError });
      chart.onCleanup(() => zone.run(() => ref.destroy()));
      ref.setInput('chart', chart);
      app.attachView(ref.hostView);
      // At once: a dialog gives the focus to the first field that it finds.
      ref.changeDetectorRef.detectChanges();
    });
}

/**
 * Symbol, interval and the others of the chart that a component in it got, as they are now. In a field, with the input
 * itself: `state = chartState(this.chart)`.
 */
export function chartState(chart: Signal<CustomChart>): Signal<ChartState> {
  const told = signal<ChartState | null>(null);
  effect((onCleanup) => onCleanup(chart().watch((state) => told.set(state))));
  return computed(() => told() ?? chart().state);
}
