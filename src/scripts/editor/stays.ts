import { PRICES } from '../../controls/inputs.ts';
import { writeNumber } from '../../controls/write-number.ts';
import type { InputDefinition, InputDefinitions, InputValue, InputValues } from '../../definition.ts';
import { ownValue } from '../../json.ts';
import type { ModuleChart } from '../../module-types.ts';

/** An input that has another default now, and that goes on with what the trader has set in the form. */
export interface Stay {
  readonly input: InputDefinition;
  readonly value: InputValue;
}

/** `set`: of each row on the chart that shows the script. */
export function staysOf(before: InputDefinitions, now: InputDefinitions, set: readonly InputValues[]): Stay[] {
  return Object.entries(now).flatMap(([name, input]) => {
    if (!Object.hasOwn(before, name) || before[name]!.default === input.default) {
      return [];
    }
    const values = new Set(
      set.flatMap((inputs) => (Object.hasOwn(inputs, name) && inputs[name] !== input.default ? [inputs[name]!] : [])),
    );
    return [...values].map((value) => ({ input, value }));
  });
}

export function sayStay({ input, value }: Stay, text: ModuleChart['text'], locale: string | undefined): string {
  const word = String(value);
  const said =
    typeof value === 'number'
      ? writeNumber(value, locale)
      : typeof value === 'boolean'
        ? value
          ? text('on')
          : text('off')
        : input.type === 'choice'
          ? text(String(ownValue(input.labels, word) ?? word))
          : input.type === 'source'
            ? text(PRICES[word as keyof typeof PRICES] ?? word)
            : word;
  return text('On this chart {input} stays at {value}', { input: text(input.label), value: said });
}
