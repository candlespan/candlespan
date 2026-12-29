# @candlespan/svelte

## @candlespan/svelte

```ts
export { AnyModule } from '@candlespan/core'
export interface AttachedChart<E extends ModuleEntry = ModuleEntry> {
  readonly attach: Attachment<HTMLElement>;
  readonly chart: Readable<Chart<E> | null>;
  readonly state: Readable<ChartState | null>;
}
export { Content } from '@candlespan/core/custom-panel'
export { CustomChart } from '@candlespan/core/custom-panel'
export { ModuleEntry } from '@candlespan/core'
export function chartAttachment<const E extends ModuleEntry = AnyModule | (() => any) | {
  title: string;
  load(): any;
}>(getOptions: () => ChartOptions<E>): NoInfer<AttachedChart<E>>;
export function chartContent(component: Component<{
  chart: CustomChart;
}>): Content;
export const chartState: (chart: CustomChart) => Readable<ChartState>;
```
