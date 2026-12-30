import type { ChartModule, ModuleChart } from '../../src/module-types.ts';

export interface Counter {
  /** Returns how many times it was called. */
  add(by: number): number;
}

/** A module with an API. `calls` has what reached the module, `cleaned` counts its cleanups. */
export function counter<const Name extends string = 'counter'>(
  name: Name = 'counter' as Name,
  more: (chart: ModuleChart) => void = () => {},
) {
  const seen = { calls: [] as number[], cleaned: 0 };
  const module: ChartModule<Name, Counter> = {
    name,
    attach(chart) {
      more(chart);
      return {
        api: { add: (by) => seen.calls.push(by) },
        cleanup: () => void seen.cleaned++,
      };
    },
  };
  return Object.assign(module, { seen });
}
