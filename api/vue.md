# @candlespan/vue

## @candlespan/vue

```ts
export { AnyModule } from '@candlespan/core'
export { Content } from '@candlespan/core/custom-panel'
export { CustomChart } from '@candlespan/core/custom-panel'
export { ModuleEntry } from '@candlespan/core'
export interface UsedChart<E extends ModuleEntry = ModuleEntry> {
  readonly chart: Readonly<ShallowRef<Chart<E> | null>>;
  readonly state: Readonly<ShallowRef<ChartState | null>>;
}
export function useChart<const E extends ModuleEntry = AnyModule | (() => any) | {
  title: string;
  load(): any;
}>(host: MaybeRefOrGetter<HTMLElement | null | undefined>, getOptions: () => ChartOptions<E>): NoInfer<UsedChart<E>>;
export function useChartContent(component: Component<{
  chart: CustomChart;
}>): {
  content: Content;
  Outlet: FunctionalComponent;
};
export function useChartState(chart: CustomChart): Readonly<ShallowRef<ChartState>>;
```
