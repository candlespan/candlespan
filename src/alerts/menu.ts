import { BIN, PENCIL } from '../controls/icons.ts';
import type { ContextItem, ModuleChart } from '../module-types.ts';
import { PAUSE, PLAY } from './icons.ts';
import type { Alert } from './types.ts';

export interface AlertActions {
  /** Undefined on a page with a form of its own. */
  readonly edit?: ((alert: Alert) => void) | undefined;
  pause(alert: Alert, paused: boolean): void;
  remove(alert: Alert): void;
}

/** What can be done with an alert, wherever it is shown. */
export function alertItems(
  alert: Alert,
  text: ModuleChart['text'],
  { edit, pause, remove }: AlertActions,
): readonly ContextItem[] {
  return [
    ...(edit && !alert.fired
      ? [{ key: 'edit', label: text('Edit'), icon: PENCIL, box: 16 as const, run: () => edit(alert) }]
      : []),
    ...(alert.fired
      ? []
      : [
          alert.paused
            ? { key: 'resume', label: text('Resume'), icon: PLAY, run: () => pause(alert, false) }
            : { key: 'pause', label: text('Pause'), icon: PAUSE, run: () => pause(alert, true) },
        ]),
    { key: 'remove', label: text('Delete'), icon: BIN, box: 16, run: () => remove(alert) },
  ];
}
