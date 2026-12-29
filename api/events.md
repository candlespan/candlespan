# @candlespan/events

## @candlespan/events

```ts
export type ChartEvent<K extends string = Standard> = { [P in K]: Readonly<{
  kind: P;
  id: string;
  symbolId: string;
} & Fields<P>>; }[K];
export { ChartModule } from '@candlespan/core'
export interface EventChange<K extends string = Standard> {
  readonly changed?: readonly ChartEvent<K>[] | undefined;
  readonly removed?: readonly string[] | undefined;
}
export type EventLook<P extends string> = {
  label?: string | undefined;
  mark?: string | undefined;
  color?: string | ((event: ChartEvent<P>) => string) | undefined;
  text?: ((event: ChartEvent<P>) => string) | undefined;
};
export type EventOptions<K extends string = Standard> = {
  available?: readonly K[] | undefined;
  source?: readonly ChartEvent<K>[] | EventSource<K> | undefined;
  controls?: boolean | undefined;
  hidden?: readonly K[] | undefined;
  looks?: { [P in K]?: EventLook<P>; } | undefined;
  onPress?: ((press: {
    readonly event: ChartEvent<K>;
    preventDefault(): void;
  }) => void) | undefined;
  popup?: ((place: {
    readonly event: ChartEvent<K>;
    readonly element: HTMLElement;
    readonly signal: AbortSignal;
    close(): void;
  }) => void | (() => void)) | undefined;
};
export interface EventRequest<K extends string = Standard> {
  readonly symbolId: string;
  readonly available: readonly K[];
  readonly from: number;
  readonly to: number;
}
export type EventSettings<K extends string> = {
  hidden: readonly K[];
};
export interface EventSource<K extends string = Standard> {
  getEvents(request: EventRequest<K>, signal: AbortSignal): readonly ChartEvent<K>[] | Promise<readonly ChartEvent<K>[]>;
  watch?(symbolId: string, tell: (change: EventChange<K>) => void, lost: () => void): () => void;
}
export interface EventsApi<K extends string = Standard> extends SettingsApi<EventSettings<K>> {
  readonly isOpen: boolean;
  open(at?: HTMLElement): void;
  close(): void;
  reload(): void;
  update(options: EventOptions<K>): void;
}
export type Standard = 'trade' | 'dividend' | 'earnings' | 'split' | 'news';
export function events(options: EventOptions & {
  available?: undefined;
}): ChartModule<'events', EventsApi, EventSettings<Standard>>;
export function events<const K extends string>(options: {
  available: readonly K[];
} & Omit<EventOptions<NoInfer<K>>, 'available'>): ChartModule<'events', EventsApi<K>, EventSettings<K>>;
// Not exported by @candlespan/events, but part of the types above:
type Fields<K> = K extends 'trade' ? Trade : K extends 'dividend' ? {
  time: When;
  amount: number;
  currency: string;
} : K extends 'earnings' ? {
  time: When | null;
  period: string;
  detail?: string | undefined;
} : K extends 'split' ? {
  time: When;
  before: number;
  after: number;
} : {
  time: When;
  title: string;
  detail?: string | undefined;
};
type Trade = {
  time: number;
  side: 'buy' | 'sell';
  quantity: {
    readonly units: number;
    readonly unit: string;
  };
  price: number;
  chartPrice?: number | null | undefined;
};
type When = number | string;
```
