import {
  afterRenderEffect,
  DestroyRef,
  ElementRef,
  inject,
  input,
  NgZone,
  signal,
  untracked,
  type InputSignal,
  type Signal,
} from '@angular/core';
import * as i0 from '@angular/core';
import type { Chart, ChartOptions, ChartState, ModuleEntry } from '../index.ts';
import { Running } from '../wrappers/running.ts';

const warn = (message: string) => console.warn(`${message} Create it once, in a field of the component.`);

/**
 * A chart that is created once, and from then on only told which options have changed. A live price goes from the datafeed
 * to the canvas and causes no change detection. `E` stands for the entries of `modules`.
 */
export class CandlespanChart<E extends ModuleEntry = ModuleEntry> {
  /** Those of `createChart`. `saved` and `barWidth` count when the chart is made, and later ones change nothing. */
  readonly options: InputSignal<ChartOptions<E>> = input.required<ChartOptions<E>>();
  private readonly made = signal<Chart<E> | null>(null);
  private readonly told = signal<ChartState | null>(null);
  /** Null until the first rendering is over, and on a server. */
  readonly chart: Signal<Chart<E> | null> = this.made.asReadonly();
  /** `chart.state`, and what `onChange` told last. No price is in it. Null without a chart. */
  readonly state: Signal<ChartState | null> = this.told.asReadonly();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // With zone.js the chart stays outside of the zone, or every live price would run change detection. What the page has
    // for it runs inside, because it may start work that has to be seen.
    const zone = inject(NgZone);
    let running: Running | undefined;
    let newest: Pick<ChartOptions, 'onChange' | 'onError' | 'onSave'> = {};
    const tellSave: ChartOptions['onSave'] = (now, before) => zone.run(() => newest.onSave?.(now, before));

    const follow = ({ onChange, onError, onSave, saved, barWidth, ...others }: ChartOptions) => {
      // One that was taken away still takes what changes before the chart has heard of that, or nobody would.
      newest = { onChange, onError, onSave: onSave ?? newest.onSave };
      // Only while there is one: the chart takes what it has told for stored.
      const options: ChartOptions = { ...others, ...(onSave && { onSave: tellSave }) };
      if (running) {
        return running.update(options);
      }
      const once = {
        saved,
        barWidth,
        onChange: (state: ChartState) => {
          this.told.set(state);
          zone.run(() => newest.onChange?.(state));
        },
        onError: (error: Parameters<NonNullable<ChartOptions['onError']>>[0]) =>
          zone.run(() => (newest.onError ?? console.error)(error)),
      };
      running = new Running(host, options, once, warn);
      const { chart } = running;
      // Also for a button of the page or a component in a panel: inside, every message of what the datafeed opens for them
      // would run change detection.
      for (const name of ['update', 'reload', 'open'] as const) {
        const run = chart[name].bind(chart) as (...args: unknown[]) => void;
        chart[name] = (...args: unknown[]) => zone.runOutsideAngular(() => run(...args));
      }
      this.made.set(chart as Chart<E>);
      this.told.set(chart.state);
    };

    // Never on a server. Only `options` counts, and nothing that the chart, the datafeed or the page reads meanwhile.
    afterRenderEffect(() => {
      const options: ChartOptions<any> = this.options();
      untracked(() => zone.runOutsideAngular(() => follow(options)));
    });
    inject(DestroyRef).onDestroy(() => {
      zone.runOutsideAngular(() => running?.destroy());
      this.made.set(null);
      this.told.set(null);
    });
  }

  // What the compiler of Angular writes in a library for a component with this selector and input, no template, and
  // `display: block`: an element is inline by default, and the chart takes the size of this one. The build of the app makes
  // its own code of it. By hand, because Angular's compiler needs another TypeScript than ours, and a build of its own.
  static ɵfac: i0.ɵɵFactoryDeclaration<CandlespanChart<any>, never> = i0.ɵɵngDeclareFactory({
    minVersion: '12.0.0',
    version: '20.0.0',
    ngImport: i0,
    type: CandlespanChart,
    deps: [],
    target: i0.ɵɵFactoryTarget.Component,
  } as never) as never;
  static ɵcmp: i0.ɵɵComponentDeclaration<
    CandlespanChart<any>,
    'candlespan-chart',
    never,
    { options: { alias: 'options'; required: true; isSignal: true } },
    {},
    never,
    never,
    true,
    never
  > = i0.ɵɵngDeclareComponent({
    minVersion: '17.1.0',
    version: '20.0.0',
    ngImport: i0,
    type: CandlespanChart,
    isStandalone: true,
    selector: 'candlespan-chart',
    inputs: {
      options: {
        classPropertyName: 'options',
        publicName: 'options',
        isSignal: true,
        isRequired: true,
        transformFunction: null,
      },
    },
    host: { styleAttribute: 'display: block' },
    template: '',
    isInline: true,
  } as never) as never;
}
