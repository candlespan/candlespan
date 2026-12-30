import { checkInputs, english, type Indicator, type InputValues } from '../define.ts';
import { colorOf, PINK, VOLUME } from '../parts.ts';
import type { PickedId, ProfileStyle, Study, VwapStyle } from './types.ts';

/** Neither up nor down, and seen on the dark and on the light background. */
const GRAY = '#8189a0';

const profile = {
  color: colorOf('Color', GRAY),
  side: {
    type: 'choice',
    label: 'Side',
    options: ['left', 'right'],
    labels: { left: 'On the left', right: 'On the right' },
    default: 'right',
  },
  width: { type: 'integer', label: 'Width in percent', default: 25, min: 5, max: 50 },
  rows: { type: 'integer', label: 'Rows', default: 48, min: 2, max: 200 },
  area: { type: 'integer', label: 'Value area in percent', default: 70, min: 1, max: 100 },
  lines: { type: 'switch', label: 'Lines at the levels', default: true },
} as const;

/** Where its bars begin: at their end it would lie behind the newest candles, and behind the profile of all in view. */
const atItsBars = { ...profile, side: { ...profile.side, default: 'left' } } as const;

/** For the list, the menu and the form of the indicators. What it shows comes from its layer. */
type StudyDefinition = Indicator & { readonly id: Study['id'] };
const inList = { group: VOLUME, pane: 'main', plots: {}, warmup: () => 0, calculate: () => ({}) } as const;

/** In the order of the menu. */
export const STUDIES: readonly StudyDefinition[] = [
  {
    ...inList,
    id: 'visible',
    inputs: profile,
    name: 'Volume profile',
    description: 'Volume by price of the bars in view',
    keywords: ['VPVR', 'VRVP', 'volume by price', 'visible range', 'point of control', 'value area'],
    icon: 'M21 4.5h-6M21 9.5H9M21 14.5H4M21 19.5h-8',
  },
  {
    ...inList,
    id: 'sessions',
    inputs: atItsBars,
    name: 'Session volume profile',
    description: 'Volume by price of each trading day',
    keywords: ['SVP', 'session profile', 'daily profile', 'volume by price'],
    icon: 'M10.5 4.5h-3M10.5 9.5H3M10.5 14.5H5.5M10.5 19.5h-3M21 4.5h-4.5M21 9.5h-3M21 14.5h-7.5M21 19.5h-5',
  },
  {
    ...inList,
    id: 'fixed',
    inputs: atItsBars,
    name: 'Fixed range volume profile',
    description: 'Volume by price between two bars that you pick',
    keywords: ['FRVP', 'fixed range', 'volume by price'],
    icon: 'M3.5 3.5v17M20.5 3.5v17M3.5 7.5h6M3.5 12h11M3.5 16.5h8',
  },
  {
    ...inList,
    id: 'anchoredVwap',
    inputs: {
      color: colorOf('Color', PINK),
      lineWidth: { type: 'number', label: 'Line width', default: 2, min: 0.5, max: 10 },
    },
    name: 'Anchored VWAP',
    description: 'Volume weighted average price from a bar that you pick',
    keywords: ['AVWAP', 'VWAP', 'anchor'],
    icon: 'M6 20.5v-17M6 16.5c5 0 5-8 9.5-8 2.5 0 3.5 2 5.5 2M4 16.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  },
];

export const IDS = STUDIES.map(({ id }) => id);

/** Whether a trader picks its bars. */
export const isPicked = (id: string): id is PickedId => id === 'fixed' || id === 'anchoredVwap';

/** With what the page wants new ones to look like. Throws for what does not fit. */
export function studiesWith(defaults: ProfileStyle = {}, vwap: VwapStyle = {}): readonly StudyDefinition[] {
  return STUDIES.map((study) => {
    const own = study.id === 'anchoredVwap' ? vwap : defaults;
    const checked = checkInputs(study, own as InputValues, english);
    if ('errors' in checked) {
      const [[name, reason]] = Object.entries(checked.errors) as [[string, string]];
      throw new RangeError(`volumeStudies: "${name}" of "${own === vwap ? 'vwap' : 'defaults'}": ${reason}`);
    }
    const inputs = Object.fromEntries(
      Object.entries(study.inputs).map(([name, input]) => [name, { ...input, default: checked.values[name] }]),
    );
    return { ...study, inputs: inputs as typeof study.inputs };
  });
}
