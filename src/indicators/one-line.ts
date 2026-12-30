import type { Bar } from '../types.ts';
import { defineLive, type Reach } from './define-live.ts';
import type { About, Defined, IndicatorDefinition } from './define.ts';
import type { Memory } from './memory.ts';
import { colorOf, lengthOf, widthOf } from './parts.ts';

type Inputs = {
  readonly length: ReturnType<typeof lengthOf<'Length'>>;
  readonly color: ReturnType<typeof colorOf<'Color'>>;
  readonly width: ReturnType<typeof widthOf<'Line width'>>;
};

type Look<Id extends string> = Pick<
  IndicatorDefinition<Id>,
  'id' | 'name' | 'keywords' | 'range' | 'levels' | 'decimals'
> &
  Readonly<Record<'description' | 'group' | 'color', string>> & { readonly length: number };

/** One line with one length in a pane of its own. `warmup` and `calculate` as in an indicator. */
/* @__NO_SIDE_EFFECTS__ */
export function oneLine<const Id extends string>(
  { length, color, ...look }: Look<Id>,
  warmup: (length: number, about: About) => number,
  calculate: (bars: readonly Bar[], length: number, about: About, memory: Memory) => number[],
  reachOf?: (length: number) => Reach,
): Defined<Id, Inputs> {
  return defineLive<Id, Inputs>(
    {
      ...look,
      inputs: { length: lengthOf('Length', length), color: colorOf('Color', color), width: widthOf('Line width') },
      warmup: (inputs, about) => warmup(inputs.length, about),
      pane: 'own',
      plots: { value: { type: 'line', color: 'color', width: 'width' } },
      calculate: (bars, inputs, about, memory) => ({ value: calculate(bars, inputs.length, about, memory) }),
    },
    reachOf && (({ length }) => reachOf(length)),
  );
}
