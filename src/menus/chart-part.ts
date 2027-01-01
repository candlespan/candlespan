import { isHardToSee } from '../controls/contrast.ts';
import type { Field } from '../controls/inputs.ts';
import type { ModuleChart, ModuleSettings } from '../module-types.ts';
import type { Theme } from '../types.ts';
import { PAIRS, type ChartLook, type Scheme } from './look.ts';
import type { Part } from './settings-form.ts';

/** Of the form alone: whether the colors count only in this chart. */
const ONLY_HERE = 'onlyHere';

const COLORS = [...PAIRS.dark, ...PAIRS.light];

/** The zones that this browser knows, after the two that go with the symbol and with the computer. */
function zonesWith(now: string): string[] {
  const { supportedValuesOf } = Intl as { supportedValuesOf?: (key: 'timeZone') => string[] };
  return [...new Set(['exchange', 'local', 'UTC', now, ...(supportedValuesOf?.('timeZone') ?? [])])];
}

/** What the form shows of the chart itself: of the colors only the pair for this theme. */
export function chartPart(
  fields: Readonly<Partial<Record<keyof ChartLook, Field>>>,
  settings: ModuleSettings<ChartLook>,
  page: () => { readonly scheme: Scheme; readonly theme: Theme },
  text: ModuleChart['text'],
): Part {
  const isOnlyHere = () => COLORS.some((key) => settings.from[key] === 'layout');
  const colors = () => PAIRS[page().scheme];
  const { grid, legend, ...pairs } = fields;
  return {
    title: 'Chart',
    fields: {
      ...pairs,
      [ONLY_HERE]: { type: 'switch', label: 'Colors only in this chart', default: false },
      grid: grid!,
      legend: legend!,
      timezone: {
        type: 'choice',
        label: 'Time zone',
        default: 'exchange',
        // The one of now can be another spelling than in the list of the browser: Asia/Kolkata and Asia/Calcutta.
        get options() {
          return zonesWith(settings.now.timezone);
        },
        labels: { exchange: 'Exchange', local: 'This computer' },
      },
    },
    shown: (key) =>
      key === ONLY_HERE
        ? !COLORS.some((each) => settings.fixed.includes(each))
        : !(COLORS as string[]).includes(key) || (colors() as readonly string[]).includes(key),
    note(key) {
      const pair = colors();
      const at = (pair as readonly string[]).indexOf(key);
      if (at < 0) {
        return null;
      }
      const [own, other] = [settings.now[pair[at]!], settings.now[pair[1 - at]!]];
      return isHardToSee(own, other, page().theme) ? text('Hard to see') : null;
    },
    settings: {
      get now() {
        return { ...settings.now, [ONLY_HERE]: isOnlyHere() };
      },
      get from() {
        return { ...settings.from, [ONLY_HERE]: 'page' as const };
      },
      get fixed() {
        return settings.fixed;
      },
      set({ [ONLY_HERE]: only, ...changes }) {
        if (only === undefined) {
          return settings.set(changes as Partial<ChartLook>);
        }
        // Both pairs: with another theme this chart must not go back to the colors of all the others.
        settings.set(Object.fromEntries(COLORS.map((key) => [key, only ? settings.now[key] : undefined])), 'layout');
      },
    },
  };
}
