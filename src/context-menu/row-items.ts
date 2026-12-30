import { AGAIN, BIN, PENCIL, SETTINGS, SHOWN } from '../controls/icons.ts';
import type { ContextItem, LegendRow, ModuleChart } from '../module-types.ts';

type Action = NonNullable<LegendRow['actions']>[number];

const ICONS: Readonly<Record<Action['icon'], string>> = {
  ...{ settings: SETTINGS, edit: PENCIL, remove: BIN, again: AGAIN, undo: AGAIN },
  ...{ show: SHOWN, hide: `${SHOWN}M3 13 13 3` },
};
/** What stands at the end, whatever the order of the buttons is. */
const LAST: Action['icon'] = 'remove';

/** The buttons of a row as items. The name of the row stands above them, so they are only a word. */
export function rowItems({ actions = [] }: LegendRow, text: ModuleChart['text']): readonly ContextItem[] {
  const words: Readonly<Partial<Record<Action['icon'], string>>> = {
    ...{ settings: text('Settings'), edit: text('Edit'), show: text('Show'), hide: text('Hide') },
    ...{ again: text('Try again'), remove: text('Remove') },
  };
  return [...actions]
    .sort((a, b) => Number(a.icon === LAST) - Number(b.icon === LAST))
    .map(({ icon, label, run }, i) => ({
      ...{ key: actions.filter((each) => each.icon === icon).length > 1 ? `${icon}-${i}` : icon },
      ...{ label: words[icon] ?? label, icon: ICONS[icon], box: 16 },
      // It knows its own button.
      run: () => run(document.body),
    }));
}
