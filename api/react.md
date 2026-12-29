# @candlespan/react

## @candlespan/react

```ts
export { AnyModule } from '@candlespan/core'
export const CandlespanChart: <const E extends ModuleEntry = AnyModule | (() => any) | {
  title: string;
  load(): any;
}>(props: CandlespanChartProps<E>) => ReactElement;
export interface CandlespanChartProps<E extends ModuleEntry = ModuleEntry> extends ChartOptions<E> {
  className?: string | undefined;
  style?: CSSProperties | undefined;
  ref?: ((chart: NoInfer<Chart<E>> | null) => void) | {
    current: Chart | null;
  } | null | undefined;
}
export { Content } from '@candlespan/core/custom-panel'
export { CustomChart } from '@candlespan/core/custom-panel'
export { ModuleEntry } from '@candlespan/core'
export function useChartContent(render: Render): [content: Content, portal: ReactNode];
export function useChartState(chart: CustomChart): ChartState;
// Not exported by @candlespan/react, but part of the types above:
type Render = (chart: CustomChart) => ReactNode;
```
