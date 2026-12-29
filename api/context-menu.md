# @candlespan/context-menu

## @candlespan/context-menu

```ts
export { ChartModule } from '@candlespan/core'
export { ContextItem } from '@candlespan/core'
export { ContextMenu } from '@candlespan/core'
export interface ContextMenuOptions {
  readonly change?: ((menu: ContextMenu) => readonly MenuGroup[]) | undefined;
}
export interface CustomMenuItemApi {
  update(changes: Partial<Omit<CustomMenuItemOptions, 'name'>>): void;
}
export interface CustomMenuItemOptions<Name extends string = string> {
  name: Name;
  label: string;
  icon?: string | undefined;
  where?: ((place: MenuPlace) => boolean) | undefined;
  onPress(chart: MenuItemChart, place: MenuPlace, signal: AbortSignal): unknown;
}
export { MenuGroup } from '@candlespan/core'
export interface MenuItemChart extends Pick<ModuleChart, 'text' | 'update'> {
  readonly state: ChartState;
}
export { MenuPlace } from '@candlespan/core'
export function contextMenu(options?: ContextMenuOptions): ChartModule<'contextMenu'>;
export function customMenuItem<const Name extends string>({ name, ...options }: CustomMenuItemOptions<Name>): ChartModule<Name, CustomMenuItemApi>;
```
