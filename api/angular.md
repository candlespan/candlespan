# @candlespan/angular

## @candlespan/angular

```ts
export class CandlespanChart<E extends ModuleEntry = ModuleEntry> {
  readonly options: InputSignal<ChartOptions<E>>;
  readonly chart: Signal<Chart<E> | null>;
  readonly state: Signal<ChartState | null>;
  constructor();
}
export { Content } from '@candlespan/core/custom-panel'
export { CustomChart } from '@candlespan/core/custom-panel'
export { ModuleEntry } from '@candlespan/core'
export function chartContent(component: Type<{
  chart: InputSignal<CustomChart>;
}>): Content;
export function chartState(chart: Signal<CustomChart>): Signal<ChartState>;
```
