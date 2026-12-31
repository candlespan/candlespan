import type { AlertsHere } from './alerts/types.ts';
import { systemClock } from './clock.ts';
import type { LayoutsHere } from './layouts/types.ts';
import type { ScriptStorage } from './scripts/types.ts';
import { alertsIn } from './storage/alerts.ts';
import { copying } from './storage/copy-scripts.ts';
import { layoutsIn } from './storage/layouts.ts';
import { removeFrom } from './storage/remove-local-data.ts';
import { savedIn, type SavedHere } from './storage/saved.ts';
import { scriptsIn, type LocalScripts } from './storage/scripts.ts';
import { tableOf } from './storage/table.ts';

export { together } from './keeping/together.ts';
export type { AlertsHere } from './alerts/types.ts';
export type { LayoutsHere } from './layouts/types.ts';
export type { SavedChart } from './module-apis.ts';
export type { SavedHere } from './storage/saved.ts';
export type { LastView } from './types.ts';

/**
 * Deletes all that this browser has stored for this trader. Destroy their charts first. In other tabs that are open the last
 * place stays.
 */
export const removeLocalData = (user: string): Promise<void> => removeFrom(user);

/**
 * One chart of one trader in this browser. `user`: your id of the trader. `chart`: a name that is the same on every visit. Neither
 * ever changes. Touches nothing before it is asked, and reading never throws: where nothing can be read, as on a server, it
 * has nothing.
 *
 * Two tabs that store in the same instant can lose one of the changes, because localStorage has no lock. Other charts of the
 * page see what is set for the person at their next start.
 */
export const localSaved = (user: string, chart: string): SavedHere => savedIn(user, chart);

export type { LocalScripts } from './storage/scripts.ts';

/**
 * The scripts of one trader in this browser, for the options of `scripts()`: `scripts({ sandbox, ...localScripts(user.id) })`.
 * `user`: your id of the trader, one that never changes. No other device has them, and the browser can delete them when its data is
 * cleared. Safari does that also after 7 days without a click on your page. Touches nothing before it is asked.
 */
export const localScripts = (user: string): LocalScripts => scriptsIn(user);

/**
 * The layouts of one trader in this browser: `layoutStore({ here: localLayouts(user.id) })`. `user`: your id of the trader, one that never changes.
 * No other device has them, and the browser can delete them when its data is cleared. Safari does that also after 7 days without a click
 * on your page. Until there is a layout, a chart begins with what `localSaved` has kept under its name.
 */
export const localLayouts = (user: string): LayoutsHere => layoutsIn(user);

/**
 * The price alerts of one trader in this browser: `alerts({ source: localAlerts({ user: user.id, feed: 'demo' }) })`. `user`: your id of the
 * trader, one that never changes. `feed`: a name for your prices, another one for another market. The chart itself watches the prices then,
 * only while the page is open and shows the symbol, so some can be missed. No other device has them. One object is enough for all charts of a page.
 */
export function localAlerts({ user, feed }: { readonly user: string; readonly feed: string }): AlertsHere {
  if (typeof feed !== 'string' || !feed) {
    throw new TypeError('localAlerts: "feed" must be a text');
  }
  return alertsIn(user, feed);
}

/**
 * Your own storage for the scripts of this trader, to which those that `localScripts(user)` has in this browser are copied: `scripts({ storage:
 * copyScripts(user.id, onServer) })`. Nothing on your server is written over, and nothing comes twice. In the browser they stay until
 * the trader deletes the script. One that your server does not take is in the list all the same, and the editor says that it is only here.
 */
export function copyScripts(user: string, to: ScriptStorage): ScriptStorage {
  const table = tableOf(user);
  return copying({ here: scriptsIn(user, table), table, there: to, clock: systemClock });
}
