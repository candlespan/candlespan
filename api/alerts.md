# @candlespan/alerts

## @candlespan/alerts

```ts
export type Alert = AlertFields & Readonly<{
  id: string;
  symbolId: string;
  fired: Fired | null;
  rev?: number | undefined;
  tickSize?: number | undefined;
  bar?: AlertBar | undefined;
}>;
export type AlertAnswer = AlertList | {
  readonly refused: {
    readonly text: string;
  };
} | void;
export type AlertBar = Readonly<{
  time: number;
  interval: Interval;
  open: number;
}>;
export type AlertChange = Readonly<{
  requestId: string;
  id: string;
}> & (Readonly<{
  kind: 'create';
  value: AlertFields & Readonly<{
    symbolId: string;
    tickSize?: number | undefined;
    bar?: AlertBar | undefined;
  }>;
}> |
Readonly<{
  kind: 'change';
  value: AlertFields & Readonly<{
    bar?: AlertBar | undefined;
  }>;
  basedOn: number | undefined;
}> | Readonly<{
  kind: 'remove';
  basedOn: number | undefined;
}>);
export type AlertChanges = Partial<AlertFields>;
export type AlertFields = Readonly<{
  rule: PriceRule;
  text: string;
  paused: boolean;
  channels: readonly string[];
}>;
export type AlertForm = Readonly<{
  element: HTMLElement;
  signal: AbortSignal;
  item: Alert | null;
  symbolId: string;
  tickSize: number;
  fields: AlertFields;
  save(fields: AlertFields): Promise<Alert>;
  close(): void;
}>;
export type AlertList = Readonly<{
  alerts: readonly AlertRow[];
  rev?: number | undefined;
}>;
export interface AlertOptions {
  source?: AlertSource | AlertsHere | null | undefined;
  controls?: boolean | undefined;
  available?: readonly Crossing[] | undefined;
  channels?: Readonly<Record<string, string>> | undefined;
  form?: ((place: AlertForm) => void | (() => void)) | undefined;
  plus?: boolean | undefined;
  onFire?: ((item: Alert & {
    readonly fired: Fired;
  }) => void) | undefined;
  color?: string | undefined;
}
export type AlertRow = Pick<Alert, 'id' | 'symbolId' | 'rule' | 'rev' | 'tickSize' | 'bar'> & Partial<Pick<Alert, 'text' | 'paused' | 'channels' | 'fired'>>;
export interface AlertSource {
  getAlerts(signal: AbortSignal): AlertList | Promise<AlertList>;
  save?(change: AlertChange, signal: AbortSignal): AlertAnswer | Promise<AlertAnswer>;
  watch?(changed: () => void, lost: () => void): () => void;
}
export interface AlertsApi {
  readonly now: AlertsNow;
  watch(listener: () => void): () => void;
  readonly isOpen: boolean;
  open(at?: HTMLElement): void;
  close(): void;
  create(at: {
    readonly symbolId: string;
    readonly price: number;
  }): void;
  edit(item: Alert): void;
  add(alert: NewAlert): Promise<Alert>;
  change(item: Alert, changes: AlertChanges): Promise<Alert>;
  remove(item: Alert): Promise<void>;
  undo(): Promise<void>;
  reload(): void;
  update(options: AlertOptions): void;
}
export { AlertsHere } from '@candlespan/core/storage'
export interface AlertsNow {
  readonly all: readonly Alert[];
  readonly active: readonly Alert[];
  readonly status: 'off' | 'loading' | 'ready' | 'failed';
  readonly pending: readonly string[];
  readonly canUndo: boolean;
}
export { ChartModule } from '@candlespan/core'
export type Crossing = 'reaches' | 'up' | 'down';
export type Fired = Readonly<{
  time: number;
  price: number;
}>;
export type NewAlert = Readonly<{
  symbolId: string;
  price: number;
  when?: Crossing | undefined;
  text?: string | undefined;
  paused?: boolean | undefined;
  channels?: readonly string[] | undefined;
}>;
export type PriceRule = Readonly<{
  kind: 'price';
  price: number;
  when: Crossing;
}>;
export function alerts(options?: AlertOptions): ChartModule<'alerts', AlertsApi>;
```
